package br.dev.mosaico.market;

import java.util.ArrayList;
import java.util.List;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

@Component
@ConditionalOnProperty(name = "mosaico.source", havingValue = "live", matchIfMissing = true)
class LiveAssetSource implements AssetSource {

	private static final int PAGE_SIZE = 1000;
	private final RestClient http = RestClient.create();
	private final String baseUrl;
	private final String token;

	LiveAssetSource(@Value("${mosaico.live.url}") String baseUrl, @Value("${mosaico.live.token:}") String token) {
		this.baseUrl = baseUrl;
		this.token = token;
	}

	@Override
	public List<RawStock> fetchAll() {
		List<RawStock> all = new ArrayList<>();
		int page = 1, pages = 1;
		while (page <= pages) {
			final int current = page;
			RawPage body = http.get()
					.uri(baseUrl + "?limit={l}&page={p}" + (token.isBlank() ? "" : "&token={t}"),
							token.isBlank()
									? new Object[] { PAGE_SIZE, current }
									: new Object[] { PAGE_SIZE, current, token })
					.retrieve().body(RawPage.class);
			if (body == null || body.stocks() == null) throw new IllegalStateException("empty response on page " + page);
			pages = body.totalPages() == null ? 1 : body.totalPages();
			all.addAll(body.stocks());
			page++;
		}
		return all;
	}
}
