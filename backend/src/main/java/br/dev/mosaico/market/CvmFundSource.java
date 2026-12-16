package br.dev.mosaico.market;

import java.io.BufferedReader;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStreamReader;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Duration;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

/**
 * Dados abertos da CVM (dados.cvm.gov.br), arquivos CSV em ZIP, separados por ";" e em ISO-8859-1.
 * FIIs: informe mensal (segmento, gestão, administrador, início, patrimônio e cotistas), ligado ao código pelo ISIN.
 * ETFs: cadastro de classes de índice (patrimônio) e de fundos (administrador e gestor), ligado pelo nome oficial.
 */
@Component
@ConditionalOnProperty(name = "mosaico.source", havingValue = "live", matchIfMissing = true)
class CvmFundSource implements FundSource {

	private static final Logger log = LoggerFactory.getLogger(CvmFundSource.class);
	private static final ZoneId SAO_PAULO = ZoneId.of("America/Sao_Paulo");
	private final WebClient web;
	private final Clock clock;
	private final String fiiUrl;
	private final String registerUrl;

	CvmFundSource(WebClient web, Clock clock, @Value("${mosaico.cvm.fii-url}") String fiiUrl,
			@Value("${mosaico.cvm.register-url}") String registerUrl) {
		this.web = web;
		this.clock = clock;
		this.fiiUrl = fiiUrl;
		this.registerUrl = registerUrl;
	}

	@Override
	public Map<String, FundFacts> fiis() {
		// O arquivo do ano começa vazio em janeiro: sem ele, vale o do ano anterior.
		int year = LocalDate.now(clock.withZone(SAO_PAULO)).getYear();
		for (int y = year; y >= year - 1; y--) {
			var zip = web.fetch(fiiUrl.replace("{year}", String.valueOf(y)), "application/zip", Duration.ofSeconds(120));
			if (zip.isEmpty()) continue;
			Map<String, List<String[]>> files = new HashMap<>();
			Map<String, String[]> headers = new HashMap<>();
			unzip(zip.get(), (name, rows, header) -> {
				if (name.contains("_geral_")) { files.put("geral", rows); headers.put("geral", header); }
				if (name.contains("_complemento_")) { files.put("comp", rows); headers.put("comp", header); }
			});
			if (!files.containsKey("geral") || files.get("geral").isEmpty()) continue;
			Map<String, FundFacts> out = fiisOf(headers.get("geral"), files.get("geral"),
					headers.getOrDefault("comp", new String[0]), files.getOrDefault("comp", List.of()));
			log.info("CVM FII reports loaded ({}): {} funds.", y, out.size());
			return out;
		}
		throw new IllegalStateException("no CVM FII report found");
	}

	/** Junta o informe geral (cadastro) e o complemento (patrimônio e cotistas), sempre o mês mais recente de cada fundo. */
	static Map<String, FundFacts> fiisOf(String[] gh, List<String[]> geral, String[] ch, List<String[]> comp) {
		Map<String, Integer> g = index(gh), c = index(ch);
		Map<String, String[]> lastGeral = latest(geral, g, "CNPJ_Fundo_Classe", "Data_Referencia");
		Map<String, String[]> lastComp = latest(comp, c, "CNPJ_Fundo_Classe", "Data_Referencia");
		Map<String, FundFacts> out = new HashMap<>();
		lastGeral.forEach((cnpj, r) -> {
			String isin = col(r, g, "Codigo_ISIN");
			// ISIN de cota de FII: BR + raiz do código na B3 + ... (BRHGLGCTF004 -> HGLG).
			if (isin == null || isin.length() != 12 || !isin.startsWith("BR")) return;
			String root = isin.substring(2, 6).toUpperCase();
			String[] k = lastComp.get(cnpj);
			FundFacts f = new FundFacts(
					Names.display(col(r, g, "Nome_Fundo_Classe")),
					col(r, g, "Segmento_Atuacao"),
					col(r, g, "Mandato"),
					col(r, g, "Tipo_Gestao"),
					Names.display(col(r, g, "Nome_Administrador")),
					null,
					year(col(r, g, "Data_Funcionamento")),
					k == null ? null : number(col(k, c, "Patrimonio_Liquido")),
					k == null ? null : longOf(col(k, c, "Total_Numero_Cotistas")));
			out.merge(root, f, (a, b) -> (b.netWorth() == null ? 0 : b.netWorth()) > (a.netWorth() == null ? 0 : a.netWorth()) ? b : a);
		});
		return out;
	}

	@Override
	public Map<String, FundFacts> etfs() {
		byte[] zip = web.fetch(registerUrl, "application/zip", Duration.ofSeconds(180))
				.orElseThrow(() -> new IllegalStateException("CVM fund register not found"));
		Map<String, List<String[]>> files = new HashMap<>();
		Map<String, String[]> headers = new HashMap<>();
		unzip(zip, (name, rows, header) -> {
			if (name.startsWith("registro_classe")) { files.put("classe", rows); headers.put("classe", header); }
			if (name.startsWith("registro_fundo")) { files.put("fundo", rows); headers.put("fundo", header); }
		});
		Map<String, FundFacts> out = etfsOf(headers.get("classe"), files.getOrDefault("classe", List.of()),
				headers.get("fundo"), files.getOrDefault("fundo", List.of()));
		log.info("CVM index fund register loaded: {} names.", out.size());
		return out;
	}

	/** Classes de índice em funcionamento, com administrador e gestor do fundo. Chave: nome oficial normalizado. */
	static Map<String, FundFacts> etfsOf(String[] ch, List<String[]> classes, String[] fh, List<String[]> funds) {
		Map<String, Integer> c = index(ch), f = index(fh);
		Map<String, String[]> fundById = new HashMap<>();
		for (String[] r : funds) fundById.put(col(r, f, "ID_Registro_Fundo"), r);
		Map<String, FundFacts> out = new HashMap<>();
		for (String[] r : classes) {
			String type = col(r, c, "Tipo_Classe");
			String status = col(r, c, "Situacao");
			if (type == null || !type.contains("FIIM") || status == null || !status.startsWith("Em Funcionamento")) continue;
			String[] fund = fundById.get(col(r, c, "ID_Registro_Fundo"));
			String className = col(r, c, "Denominacao_Social");
			FundFacts facts = new FundFacts(Names.display(className), null, null, null,
					fund == null ? null : Names.display(col(fund, f, "Administrador")),
					fund == null ? null : Names.display(col(fund, f, "Gestor")),
					null, number(col(r, c, "Patrimonio_Liquido")), null);
			out.putIfAbsent(Names.key(className), facts);
			if (fund != null) out.putIfAbsent(Names.key(col(fund, f, "Denominacao_Social")), facts);
		}
		out.remove("");
		return out;
	}

	interface CsvFile {
		void accept(String name, List<String[]> rows, String[] header);
	}

	/** Lê cada CSV do ZIP (ISO-8859-1, separado por ";"). */
	static void unzip(byte[] zip, CsvFile each) {
		try (ZipInputStream in = new ZipInputStream(new ByteArrayInputStream(zip))) {
			ZipEntry e;
			while ((e = in.getNextEntry()) != null) {
				if (!e.getName().endsWith(".csv")) continue;
				BufferedReader reader = new BufferedReader(new InputStreamReader(in, StandardCharsets.ISO_8859_1));
				String head = reader.readLine();
				if (head == null) continue;
				List<String[]> rows = new ArrayList<>();
				String line;
				while ((line = reader.readLine()) != null) rows.add(line.split(";", -1));
				each.accept(e.getName(), rows, head.split(";", -1));
			}
		} catch (IOException ex) {
			throw new UncheckedIOException(ex);
		}
	}

	static Map<String, Integer> index(String[] header) {
		Map<String, Integer> out = new HashMap<>();
		if (header != null) for (int i = 0; i < header.length; i++) out.put(header[i].trim(), i);
		return out;
	}

	/** Última linha de cada chave, pela data (texto ISO: a ordem de texto é a de data). */
	static Map<String, String[]> latest(List<String[]> rows, Map<String, Integer> idx, String key, String date) {
		Map<String, String[]> out = new HashMap<>();
		for (String[] r : rows) {
			String k = col(r, idx, key);
			if (k == null) continue;
			String[] prev = out.get(k);
			if (prev == null || String.valueOf(col(r, idx, date)).compareTo(String.valueOf(col(prev, idx, date))) > 0) out.put(k, r);
		}
		return out;
	}

	static String col(String[] row, Map<String, Integer> idx, String name) {
		Integer i = idx.get(name);
		if (i == null || i >= row.length) return null;
		String v = row[i].trim();
		return v.isEmpty() ? null : v;
	}

	static Integer year(String date) {
		if (date == null || date.length() < 4) return null;
		try {
			int y = Integer.parseInt(date.substring(0, 4));
			return y > 1900 ? y : null;
		} catch (NumberFormatException e) {
			return null;
		}
	}

	static Double number(String s) {
		if (s == null) return null;
		try {
			double v = Double.parseDouble(s.replace(",", "."));
			return Double.isFinite(v) && v > 0 ? v : null;
		} catch (NumberFormatException e) {
			return null;
		}
	}

	static Long longOf(String s) {
		Double d = number(s);
		return d == null ? null : Math.round(d);
	}
}
