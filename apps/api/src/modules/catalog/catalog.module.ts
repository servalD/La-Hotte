import { PublisherPolicy } from './domain/moderation';
import { PrismaPublisherPolicy } from './infrastructure/publisher-policy';
import { Module } from '@nestjs/common';
import { PrivateImages } from './application/private-images';
import {
  CreateProduct,
  GetImage,
  GetOwnProduct,
  ListOwnProducts,
  ProductCatalog,
  UpdateProduct,
} from './application/manage-products.use-case';
import {
  CreateProductFromLink,
  CreateProductFromPhoto,
  FailStaleExtractions,
  RunExtraction,
} from './application/extract-product.use-case';
import {
  ExtractionCache,
  ExtractionQueue,
  PageAnalyzer,
  ProductExtractor,
} from './domain/extraction.ports';
import { PageFetcher } from './domain/page-fetcher.port';
import { ClaudeProductExtractor } from './infrastructure/claude-product-extractor';
import { OpenRouterProductExtractor } from './infrastructure/openrouter-product-extractor';
import { AppConfig } from '../../platform/config/env';
import {
  InProcessExtractionQueue,
  PrismaExtractionCache,
} from './infrastructure/extraction-adapters';
import { HtmlPageAnalyzer } from './infrastructure/html-page-analyzer';
import { ImageStore, ProductRepository } from './domain/product.ports';
import { HttpPageFetcher } from './infrastructure/http-page-fetcher';
import { DiskImageStore } from './infrastructure/disk-image-store';
import { PrismaProductRepository } from './infrastructure/prisma-product-repository';
import { ImagesController, ProductsController } from './presentation/products.controller';

/** Module `catalog` : fiches article (ART-01 à ART-06) et images (EXT-47). */
@Module({
  controllers: [ProductsController, ImagesController],
  providers: [
    { provide: PublisherPolicy, useClass: PrismaPublisherPolicy },
    CreateProduct,
    GetOwnProduct,
    ListOwnProducts,
    UpdateProduct,
    GetImage,
    ProductCatalog,
    PrivateImages,
    { provide: ProductRepository, useClass: PrismaProductRepository },
    { provide: ImageStore, useClass: DiskImageStore },
    { provide: PageFetcher, useClass: HttpPageFetcher },
    CreateProductFromLink,
    CreateProductFromPhoto,
    RunExtraction,
    FailStaleExtractions,
    { provide: PageAnalyzer, useClass: HtmlPageAnalyzer },
    {
      // EXT-30 : OpenRouter si sa clé est renseignée, Anthropic sinon.
      provide: ProductExtractor,
      useFactory: (config: AppConfig) =>
        config.env.OPENROUTER_API_KEY
          ? new OpenRouterProductExtractor(config)
          : new ClaudeProductExtractor(config),
      inject: [AppConfig],
    },
    { provide: ExtractionCache, useClass: PrismaExtractionCache },
    { provide: ExtractionQueue, useClass: InProcessExtractionQueue },
  ],
  exports: [ProductCatalog, PrivateImages, ListOwnProducts],
})
export class CatalogModule {}
