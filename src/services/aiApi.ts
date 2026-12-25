import type {
  MarketInsightResult,
  Product,
  SemanticSearchResult,
} from '../types';

export async function runSemanticProductSearch(
  query: string,
  products: Product[]
): Promise<{results: SemanticSearchResult[]; model: string}> {
  const response = await fetch('/api/search/semantic', {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({
      query,
      products: products.map((p) => ({
        id: p.id,
        name: p.name,
        category: p.category,
        description: p.description,
        price: p.salePrice ?? p.price,
      })),
    }),
  });

  if (!response.ok) {
    const err = await response.json().catch(() => ({}));
    throw new Error(err.error || 'Smart search is currently unavailable.');
  }

  return (await response.json()) as {
    results: SemanticSearchResult[];
    model: string;
  };
}

export async function fetchMarketPriceInsights(params: {
  productName: string;
  category?: string;
  currency: string;
}): Promise<MarketInsightResult> {
  const response = await fetch('/api/insights/search', {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify(params),
  });

  if (!response.ok) {
    const err = await response.json().catch(() => ({}));
    throw new Error(err.error || 'Market lookup is currently unavailable.');
  }

  return (await response.json()) as MarketInsightResult;
}
