import { Controller, Param, Post, UseGuards } from '@nestjs/common';
import type { AuthUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/current-user.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { LiveKitService } from './livekit.service';

@Controller('shows')
export class LiveKitController {
  constructor(private readonly livekit: LiveKitService) {}

  // POST /shows/:id/livekit-token  (Authorization: Bearer <access token>)
  // -> { url, token, roomName, role: "host" | "viewer", identity }
  // Identity/role come from the JWT: host only if you are the show's
  // seller. 503 if LiveKit env vars are unset (mobile falls back to demo).
  @Post(':id/livekit-token')
  @UseGuards(JwtAuthGuard)
  token(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.livekit.createToken(id, user);
  }
}
