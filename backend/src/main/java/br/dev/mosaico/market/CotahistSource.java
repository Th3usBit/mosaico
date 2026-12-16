package br.dev.mosaico.market;

import java.io.BufferedReader;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStreamReader;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.time.Duration;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.HashMap;
import java.util.Map;
import java.util.TreeMap;
import java.util.zip.ZipInputStream;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

/**
 * Lê os arquivos diários COTAHIST da B3 (séries históricas, públicos e gratuitos) dos últimos pregões.
 * Cada linha de cotação traz o número de negócios e o volume financeiro do ativo no dia.
 * Com `mosaico.history.cache-dir`, cada arquivo baixado fica guardado em disco: o de um dia passado nunca muda,
 * então a próxima execução só baixa o que falta (no GitHub Actions, a pasta vai no cache entre as execuções).
 */
@Component
@ConditionalOnProperty(name = "mosaico.source", havingValue = "live", matchIfMissing = true)
class CotahistSource implements TradingHistorySource {

	private static final Logger log = LoggerFactory.getLogger(CotahistSource.class);
	private static final DateTimeFormatter DAY = DateTimeFormatter.ofPattern("ddMMyyyy");
	private static final ZoneId SAO_PAULO = ZoneId.of("America/Sao_Paulo");
	static final int SESSIONS = 21;      // cerca de um mês de pregões
	private static final int MAX_LOOKBACK_DAYS = 50;

	private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(10)).build();
	private static final String NO_SESSION = ".sem-pregao";
	private final String urlTemplate;
	private final Clock clock;
	private final Path cacheDir;

	CotahistSource(@Value("${mosaico.history.url}") String urlTemplate, Clock clock,
			@Value("${mosaico.history.cache-dir:}") String cacheDir) {
		this.urlTemplate = urlTemplate;
		this.clock = clock;
		this.cacheDir = cacheDir == null || cacheDir.isBlank() ? null : Path.of(cacheDir);
	}

	@Override
	public Map<LocalDate, Map<String, TradingDay>> load() {
		Map<LocalDate, Map<String, TradingDay>> days = new TreeMap<>();
		LocalDate day = today();
		for (int back = 0; back < MAX_LOOKBACK_DAYS && days.size() < SESSIONS; back++, day = day.minusDays(1)) {
			if (day.getDayOfWeek().getValue() >= 6) continue; // fim de semana não tem pregão
			try {
				Map<String, TradingDay> one = download(day);
				if (!one.isEmpty()) days.put(day, one);
			} catch (IOException | RuntimeException e) {
				log.warn("Could not read the trading file of {}: {}", day, e.toString());
			} catch (InterruptedException e) {
				Thread.currentThread().interrupt();
				break;
			}
		}
		log.info("Trading history loaded: {} sessions.", days.size());
		forgetOlderThan(day);
		return days;
	}

	private Map<String, TradingDay> download(LocalDate day) throws IOException, InterruptedException {
		byte[] zip = cached(day);
		if (zip == null) {
			HttpRequest req = HttpRequest.newBuilder(URI.create(urlTemplate.replace("{date}", DAY.format(day))))
					.timeout(Duration.ofSeconds(60)).GET().build();
			HttpResponse<byte[]> res = http.send(req, HttpResponse.BodyHandlers.ofByteArray());
			if (res.statusCode() == 404) {
				// Feriado. Só um dia que já passou fica marcado: o arquivo de hoje sai depois do fechamento.
				if (day.isBefore(today())) remember(day, NO_SESSION, new byte[0]);
				return Map.of();
			}
			if (res.statusCode() != 200) throw new IOException("HTTP " + res.statusCode());
			zip = res.body();
			remember(day, ".zip", zip);
		}
		if (zip.length == 0) return Map.of();
		try (ZipInputStream in = new ZipInputStream(new ByteArrayInputStream(zip))) {
			if (in.getNextEntry() == null) return Map.of();
			return parse(new BufferedReader(new InputStreamReader(in, StandardCharsets.ISO_8859_1)));
		}
	}

	private LocalDate today() {
		return clock.instant().atZone(SAO_PAULO).toLocalDate();
	}

	/** O arquivo guardado do dia (vazio se o dia não teve pregão), ou nulo se ainda não foi baixado. */
	private byte[] cached(LocalDate day) throws IOException {
		if (cacheDir == null) return null;
		Path zip = cacheDir.resolve(DAY.format(day) + ".zip");
		if (Files.isRegularFile(zip)) return Files.readAllBytes(zip);
		if (Files.exists(cacheDir.resolve(DAY.format(day) + NO_SESSION))) return new byte[0];
		return null;
	}

	/** Apaga do cache os dias que já saíram da janela: a pasta não cresce sem fim. */
	private void forgetOlderThan(LocalDate oldest) {
		if (cacheDir == null || !Files.isDirectory(cacheDir)) return;
		try (var files = Files.list(cacheDir)) {
			files.forEach(f -> {
				String name = f.getFileName().toString();
				if (name.length() < 8) return;
				try {
					if (LocalDate.parse(name.substring(0, 8), DAY).isBefore(oldest)) Files.deleteIfExists(f);
				} catch (RuntimeException | IOException e) {
					// nome que não é data: não é nosso, fica
				}
			});
		} catch (IOException e) {
			log.warn("Could not clean the trading cache: {}", e.toString());
		}
	}

	private void remember(LocalDate day, String suffix, byte[] bytes) {
		if (cacheDir == null) return;
		try {
			Files.createDirectories(cacheDir);
			Path tmp = cacheDir.resolve(DAY.format(day) + suffix + ".tmp");
			Files.write(tmp, bytes);
			Files.move(tmp, cacheDir.resolve(DAY.format(day) + suffix), java.nio.file.StandardCopyOption.REPLACE_EXISTING);
		} catch (IOException e) {
			log.warn("Could not keep the trading file of {}: {}", day, e.toString());
		}
	}

	/**
	 * Layout do COTAHIST: tipo de registro 01 = cotação; mercado 010 = à vista; código BDI 96 = fracionário (fora).
	 * Posições (base 1): 13-24 código, 148-152 negócios, 171-188 volume financeiro com duas casas decimais.
	 */
	static Map<String, TradingDay> parse(BufferedReader reader) throws IOException {
		Map<String, TradingDay> out = new HashMap<>();
		String line;
		while ((line = reader.readLine()) != null) {
			if (line.length() < 188 || !line.startsWith("01")) continue;
			if (!"010".equals(line.substring(24, 27)) || "96".equals(line.substring(10, 12))) continue;
			try {
				String ticker = line.substring(12, 24).trim();
				long trades = Long.parseLong(line.substring(147, 152).trim());
				double volume = Long.parseLong(line.substring(170, 188).trim()) / 100.0;
				out.merge(ticker, new TradingDay(trades, volume), TradingDay::plus);
			} catch (NumberFormatException e) {
				// linha malformada: ignora
			}
		}
		return out;
	}
}
