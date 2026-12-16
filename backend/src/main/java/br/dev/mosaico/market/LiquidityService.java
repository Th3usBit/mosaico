package br.dev.mosaico.market;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;

/** Guarda o histórico de negociação e aplica a regra de liquidez aos ativos. */
@Service
public class LiquidityService {

	private static final Logger log = LoggerFactory.getLogger(LiquidityService.class);

	/** Avisa que o histórico mudou e a classificação precisa ser refeita. */
	public record HistoryLoaded() {
	}

	private final TradingHistorySource source;
	private final ApplicationEventPublisher events;
	private volatile Map<String, LiquidityScorer.Score> scores = Map.of();

	public LiquidityService(TradingHistorySource source, ApplicationEventPublisher events) {
		this.source = source;
		this.events = events;
	}

	/** "history" quando o ranking usa os últimos pregões; "day" quando só o volume de hoje. */
	public String rankBasis() {
		return scores.isEmpty() ? "day" : "history";
	}

	public List<Asset> score(List<Asset> assets) {
		return LiquidityScorer.apply(assets, scores);
	}

	public void reload() {
		try {
			Map<LocalDate, Map<String, TradingDay>> history = source.load();
			// Poucos pregões não dão uma média confiável: fica a regra do dia.
			if (history.size() < 5) {
				log.warn("Only {} sessions of history; using today's turnover rule.", history.size());
				return;
			}
			scores = LiquidityScorer.scores(history);
			events.publishEvent(new HistoryLoaded());
		} catch (RuntimeException e) {
			log.warn("History reload failed; keeping the previous scores: {}", e.toString());
		}
	}
}
