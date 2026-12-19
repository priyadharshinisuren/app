import { Module } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';
import { AuctionsModule } from './modules/auctions/auctions.module';
import { AuthModule } from './modules/auth/auth.module';
import { CatalogModule } from './modules/catalog/catalog.module';
import { HealthModule } from './modules/health/health.module';
import { LiveKitModule } from './modules/livekit/livekit.module';
import { OrdersModule } from './modules/orders/orders.module';
import { ProductsModule } from './modules/products/products.module';
import { RealtimeModule } from './modules/realtime/realtime.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { SellerModule } from './modules/seller/seller.module';
import { ShowsModule } from './modules/shows/shows.module';
import { PrismaModule } from './prisma/prisma.module';

// Modular monolith: clear module boundaries now, split into services later
// only if scale demands it. See ARCHITECTURE.md.
@Module({
  imports: [
    // Drives the auction closing sweep (@Interval in AuctionClosingService).
    ScheduleModule.forRoot(),
    PrismaModule,
    RealtimeModule,
    HealthModule,
    AuthModule,
    CatalogModule,
    ProductsModule,
    ShowsModule,
    LiveKitModule,
    AuctionsModule,
    OrdersModule,
    NotificationsModule,
    SellerModule,
  ],
})
export class AppModule {}
