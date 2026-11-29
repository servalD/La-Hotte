import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import { AppConfig } from '../../../platform/config/env';
import { type ModelOutcome, type ModelUsage, ProductExtractor } from '../domain/extraction.ports';
import {
  MAX_TOKENS,
  NO_USAGE,
  PHOTO_INSTRUCTION,
  ProductSchema,
  SYSTEM,
  toCandidate,
} from './claude-product-extractor';

// EXT-30 à EXT-33, ADR 0007 : même contrat que ClaudeProductExtractor, via OpenRouter (API
// compatible OpenAI), pour pouvoir utiliser un modèle gratuit (`openrouter/free`). Le modèle n'a
// aucun outil ; le contenu de la page ou de la photo est dans le message utilisateur seulement ;
// rien d'autre n'est envoyé (EXT-33). La sortie suit le même schéma, puis la validation du domaine.
const ENDPOINT = 'https://openrouter.ai/api/v1/chat/completions';
const TIMEOUT_MS = 60_000;

/** Client injecté par les tests (faux `fetch`) ; absent en production. */
export type FetchLike = (input: string, init: RequestInit) => Promise<Response>;

const ReplySchema = z.object({
  choices: z
    .array(
      z.object({
        finish_reason: z.string().nullish(),
        message: z.object({
          content: z.string().nullish(),
          refusal: z.string().nullish(),
        }),
      }),
    )
    .min(1),
  usage: z.object({ prompt_tokens: z.number(), completion_tokens: z.number() }).partial().nullish(),
});

/** Les modèles gratuits entourent parfois le JSON d'une clôture Markdown. */
function unfence(text: string): string {
  const match = /^\s*```(?:json)?\s*([\s\S]*?)\s*```\s*$/i.exec(text);
  return match?.[1] ?? text;
}

@Injectable()
export class OpenRouterProductExtractor extends ProductExtractor {
  private readonly apiKey: string | undefined;
  private readonly model: string;
  private readonly denyDataCollection: boolean;
  private readonly origin: string;
  private readonly schema = z.toJSONSchema(ProductSchema);

  constructor(
    config: AppConfig,
    private readonly fetchImpl: FetchLike = (url, init) => fetch(url, init),
  ) {
    super();
    this.apiKey = config.env.OPENROUTER_API_KEY;
    this.model = config.env.OPENROUTER_MODEL;
    this.denyDataCollection = config.env.OPENROUTER_DATA_COLLECTION === 'deny';
    this.origin = config.env.WEB_ORIGIN;
  }

  fromPageText(text: string): Promise<ModelOutcome> {
    // EXT-31 (revue SEC-40, M4) : la page ne referme pas la balise qui l'encadre.
    const safe = text.replace(/<\/?page_text/gi, '<page-text');
    return this.extract([{ type: 'text', text: `<page_text>\n${safe}\n</page_text>` }]);
  }

  fromPhoto(webp: Buffer): Promise<ModelOutcome> {
    return this.extract([
      {
        type: 'image_url',
        image_url: { url: `data:image/webp;base64,${webp.toString('base64')}` },
      },
      { type: 'text', text: PHOTO_INSTRUCTION },
    ]);
  }

  /** EXT-32 : une seule nouvelle tentative sur une sortie invalide ; aucune après un refus. */
  private async extract(content: readonly object[]): Promise<ModelOutcome> {
    if (!this.apiKey) return { status: 'unavailable' };
    let usage: ModelUsage = NO_USAGE;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      let reply: z.infer<typeof ReplySchema>;
      try {
        const response = await this.fetchImpl(ENDPOINT, {
          method: 'POST',
          headers: {
            authorization: `Bearer ${this.apiKey}`,
            'content-type': 'application/json',
            'http-referer': this.origin,
            'x-title': 'La Hotte',
          },
          body: JSON.stringify({
            model: this.model,
            max_tokens: MAX_TOKENS,
            temperature: 0,
            response_format: {
              type: 'json_schema',
              json_schema: { name: 'product', strict: true, schema: this.schema },
            },
            // Seuls les fournisseurs qui gèrent le schéma ; option : refuser ceux qui conservent
            // ou exploitent les requêtes (OPENROUTER_DATA_COLLECTION=deny).
            provider: {
              require_parameters: true,
              ...(this.denyDataCollection ? { data_collection: 'deny' } : {}),
            },
            messages: [
              { role: 'system', content: SYSTEM },
              { role: 'user', content },
            ],
          }),
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });
        // Panne, plafond, clé refusée : aucun message d'erreur n'est relayé (invariant 7).
        if (!response.ok) return { status: 'unavailable' };
        const parsed = ReplySchema.safeParse(await response.json());
        if (!parsed.success) return { status: 'unavailable' };
        reply = parsed.data;
      } catch {
        return { status: 'unavailable' };
      }
      usage = {
        inputTokens: usage.inputTokens + (reply.usage?.prompt_tokens ?? 0),
        outputTokens: usage.outputTokens + (reply.usage?.completion_tokens ?? 0),
      };
      const choice = reply.choices[0];
      if (!choice) return { status: 'unavailable' };
      if (choice.message.refusal || choice.finish_reason === 'content_filter') {
        return { status: 'refused', usage };
      }
      const text = choice.message.content;
      if (choice.finish_reason === 'stop' && text) {
        try {
          const result = ProductSchema.safeParse(JSON.parse(unfence(text)));
          if (result.success) return { status: 'ok', candidate: toCandidate(result.data), usage };
        } catch {
          // JSON invalide : nouvelle tentative.
        }
      }
    }
    return { status: 'invalid', usage };
  }
}
