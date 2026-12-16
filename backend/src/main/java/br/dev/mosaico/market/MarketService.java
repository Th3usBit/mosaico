package br.dev.mosaico.market;

import java.time.Clock;
import java.time.Instant;
import java.util.Comparator;
import java.util.List;
import java.util.Optional;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Service;

/** Mantém em memória a última fotografia do mercado e a renova de tempos em tempos. */
@Service
public class MarketService {

	private static final Logger log = LoggerFactory.getLogger(MarketService.class);
	static final int MIN_ASSETS = 50; // abaixo disso a origem provavelmente falhou

	private final AssetSource source;
	private final Clock clock;
	private final LiquidityService liquidity;
	private volatile Snapshot snapshot;
	private volatile List<Asset> unscored = List.of();
	private int revision;
	private volatile java.util.Set<String> rescuedLogos = java.util.Set.of();

	public MarketService(AssetSource source, Clock clock, LiquidityService liquidity) {
		this.source = source;
		this.clock = clock;
		this.liquidity = liquidity;
	}

	public record Snapshot(Instant updatedAt, int revision, List<Asset> assets) {
		public int count() {
			return assets.size();
		}
	}

	public Optional<Snapshot> current() {
		return Optional.ofNullable(snapshot);
	}

	public String rankBasis() {
		return liquidity.rankBasis();
	}

	/** Quando o histórico de negociação chega ou muda, refaz a classificação sem esperar a próxima atualização. */
	@EventListener
	public synchronized void onHistory(LiquidityService.HistoryLoaded event) {
		Snapshot s = snapshot;
		if (s == null) return;
		snapshot = new Snapshot(s.updatedAt(), ++revision, view(unscored));
	}

	/** Marca logos que a lista de ativos não indicava, mas que existem de verdade. */
	public synchronized void markLogos(java.util.Set<String> tickers) {
		if (tickers.equals(rescuedLogos)) return;
		rescuedLogos = java.util.Set.copyOf(tickers);
		Snapshot s = snapshot;
		if (s != null) snapshot = new Snapshot(s.updatedAt(), ++revision, view(unscored));
	}

	/** Aplica a regra de liquidez e os logos confirmados aos ativos recém-lidos. */
	private List<Asset> view(List<Asset> assets) {
		java.util.Set<String> rescued = rescuedLogos;
		List<Asset> withLogos = assets.stream()
				.map(a -> !a.hasLogo() && rescued.contains(a.ticker()) ? a.withLogo(true) : a).toList();
		return liquidity.score(withLogos);
	}

	public void refresh() {
		try {
			List<Asset> assets = source.fetchAll().stream()
					.map(AssetNormalizer::normalize).flatMap(Optional::stream)
					.sorted(Comparator.comparingDouble(Asset::turnover).reversed())
					.toList();
			if (assets.size() < MIN_ASSETS) {
				log.warn("Only {} assets received; keeping the previous snapshot.", assets.size());
				return;
			}
			unscored = assets;
			synchronized (this) {
				snapshot = new Snapshot(clock.instant(), ++revision, view(assets));
			}
			log.info("Market refreshed: {} assets.", assets.size());
		} catch (RuntimeException e) {
			log.warn("Market refresh failed; keeping the previous snapshot: {}", e.toString());
		}
	}
}
