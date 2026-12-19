import { Controller, Get, Query } from '@nestjs/common';
import { CatalogService } from './catalog.service';

// Public discovery endpoints (no auth to browse).
@Controller()
export class CatalogController {
  constructor(private readonly catalog: CatalogService) {}

  @Get('categories')
  categories() {
    return this.catalog.categories();
  }

  @Get('feed')
  feed(
    @Query('cursor') cursor?: string,
    @Query('category') category?: string,
    @Query('limit') limit?: string,
  ) {
    return this.catalog.feed({
      cursor,
      category,
      limit: limit ? parseInt(limit, 10) : undefined,
    });
  }

  @Get('search')
  search(@Query('q') q = '') {
    return this.catalog.search(q);
  }
}
