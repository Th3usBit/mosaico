package br.dev.mosaico.market;

import java.util.List;

public record RawPage(Integer totalPages, List<RawStock> stocks) {
}
