package br.dev.mosaico.market;

import java.time.LocalDate;
import java.util.Map;

/** Histórico recente de negociação: pregão -> (código do ativo -> negociação do dia). */
public interface TradingHistorySource {
	Map<LocalDate, Map<String, TradingDay>> load();
}
