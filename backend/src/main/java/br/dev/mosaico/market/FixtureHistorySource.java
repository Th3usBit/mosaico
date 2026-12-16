package br.dev.mosaico.market;

import java.time.LocalDate;
import java.util.Map;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

/** Sem internet não há histórico: a liquidez cai na regra do volume do dia. */
@Component
@ConditionalOnProperty(name = "mosaico.source", havingValue = "fixture")
class FixtureHistorySource implements TradingHistorySource {
	@Override
	public Map<LocalDate, Map<String, TradingDay>> load() {
		return Map.of();
	}
}
