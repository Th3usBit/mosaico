package br.dev.mosaico.market;

import java.util.Optional;

/** De onde vêm os logos dos ativos. Devolve vazio quando o ativo não tem logo. */
public interface LogoSource {
	Optional<byte[]> fetch(String ticker);
}
