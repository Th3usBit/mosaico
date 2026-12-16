package br.dev.mosaico;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;

@SpringBootApplication
public class MosaicoApiApplication {

	/**
	 * Gera o site estático e termina (sem servidor). Uso: `--mosaico.export.dir=PASTA [--mosaico.export.parts=market]`.
	 * Se a geração falhar, a saída é diferente de zero e nada pela metade é publicado.
	 */
	public static void main(String[] args) {
		System.exit(SpringApplication.exit(SpringApplication.run(MosaicoApiApplication.class, args)));
	}
}
