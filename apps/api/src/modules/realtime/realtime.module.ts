import { Global, Module } from '@nestjs/common';
import { RealtimeEventsService } from './realtime-events.service';

// Global so REST controllers (auctions, shows) can broadcast room events
// without importing the gateway module and creating circular deps.
@Global()
@Module({
  providers: [RealtimeEventsService],
  exports: [RealtimeEventsService],
})
export class RealtimeModule {}
