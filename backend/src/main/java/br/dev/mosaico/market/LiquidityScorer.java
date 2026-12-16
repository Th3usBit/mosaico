package br.dev.mosaico.market;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * Define quais ativos são de maior negociação.
 *
 * Com histórico, segue a ideia do Índice de Negociabilidade da B3: em cada pregão, o ativo pesa
 * (negócios / total de negócios)^(1/3) x (volume / volume total)^(2/3); o índice é a média dos pregões.
 * Só entra quem esteve presente em pelo menos 95% dos pregões, e, em cada tipo, ficam os mais negociáveis
 * até somar 99% do índice (o corte do IBrA).
 *
 * Sem histórico, usa o volume financeiro do dia com o mesmo corte de 99%, ignorando quem movimentou menos de R$ 1 mi.
 */
final class LiquidityScorer {

	static final double COVERAGE = 0.99;
	static final double MIN_PRESENCE = 0.95;
	static final double MIN_TURNOVER = 1_000_000;

	private LiquidityScorer() {
	}

	record Score(double index, double presence) {
	}

	/** Índice de negociabilidade médio e presença em pregão de cada ativo. */
	static Map<String, Score> scores(Map<LocalDate, Map<String, TradingDay>> history) {
		Map<String, double[]> acc = new HashMap<>(); // [soma do índice, pregões com negócio]
		for (Map<String, TradingDay> day : history.values()) {
			double totalTrades = 0, totalVolume = 0;
			for (TradingDay d : day.values()) { totalTrades += d.trades(); totalVolume += d.volume(); }
			if (totalTrades <= 0 || totalVolume <= 0) continue;
			for (Map.Entry<String, TradingDay> e : day.entrySet()) {
				TradingDay d = e.getValue();
				if (d.trades() <= 0 || d.volume() <= 0) continue;
				double in = Math.pow(d.trades() / totalTrades, 1.0 / 3) * Math.pow(d.volume() / totalVolume, 2.0 / 3);
				double[] a = acc.computeIfAbsent(e.getKey(), k -> new double[2]);
				a[0] += in;
				a[1] += 1;
			}
		}
		int sessions = history.size();
		Map<String, Score> out = new HashMap<>();
		acc.forEach((k, a) -> out.put(k, new Score(a[0] / sessions, a[1] / sessions)));
		return out;
	}

	/** Marca cada ativo como líquido ou não e numera os líquidos (1 = mais negociado do seu tipo). */
	static List<Asset> apply(List<Asset> assets, Map<String, Score> scores) {
		boolean hasHistory = !scores.isEmpty();
		Map<String, List<Asset>> byType = new HashMap<>();
		for (Asset a : assets) byType.computeIfAbsent(a.category(), k -> new ArrayList<>()).add(a);

		Map<String, Integer> rankOf = new HashMap<>();
		for (List<Asset> list : byType.values()) {
			List<Asset> eligible = new ArrayList<>();
			for (Asset a : list) {
				if (hasHistory) {
					Score s = scores.get(a.ticker());
					if (s != null && s.presence() >= MIN_PRESENCE) eligible.add(a);
				} else if (a.turnover() >= MIN_TURNOVER) {
					eligible.add(a);
				}
			}
			java.util.function.ToDoubleFunction<Asset> weight = a -> hasHistory ? scores.get(a.ticker()).index() : a.turnover();
			eligible.sort(Comparator.comparingDouble(weight).reversed().thenComparing(Asset::ticker));
			double total = eligible.stream().mapToDouble(weight).sum();
			double acc = 0;
			int rank = 0;
			for (Asset a : eligible) {
				if (acc >= total * COVERAGE) break;
				rankOf.put(a.ticker(), ++rank);
				acc += weight.applyAsDouble(a);
			}
		}
		return assets.stream().map(a -> {
			Integer r = rankOf.get(a.ticker());
			return r == null ? a.withLiquidity(false, 0) : a.withLiquidity(true, r);
		}).toList();
	}
}
