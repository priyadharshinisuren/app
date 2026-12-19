import {
  ForbiddenException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { AccessToken } from 'livekit-server-sdk';
import { PrismaService } from '../../prisma/prisma.service';
import type { AuthUser } from '../auth/auth.types';

export type LiveKitRole = 'host' | 'viewer';

export interface LiveKitTokenResponse {
  url: string;
  token: string;
  roomName: string;
  role: LiveKitRole;
  identity: string;
}

const TOKEN_TTL = '2h';

@Injectable()
export class LiveKitService {
  constructor(private readonly prisma: PrismaService) {}

  private config() {
    const url = process.env.LIVEKIT_URL;
    const apiKey = process.env.LIVEKIT_API_KEY;
    const apiSecret = process.env.LIVEKIT_API_SECRET;
    if (!url || !apiKey || !apiSecret) {
      // 503 (not 500): the app treats this as "demo mode" and falls back to
      // the placeholder stage instead of crashing.
      throw new ServiceUnavailableException(
        'LiveKit is not configured. Set LIVEKIT_URL, LIVEKIT_API_KEY and ' +
          'LIVEKIT_API_SECRET in apps/api/.env (see README "Live video (LiveKit)").',
      );
    }
    return { url, apiKey, apiSecret };
  }

  async createToken(
    showId: string,
    user: AuthUser,
  ): Promise<LiveKitTokenResponse> {
    const { url, apiKey, apiSecret } = this.config();

    const show = await this.prisma.liveShow.findUnique({
      where: { id: showId },
    });
    if (!show) throw new NotFoundException('Show not found');

    // One LiveKit room per show. Persist it on the show (roomId column) the
    // first time so restarts/rejoins land in the same room.
    const roomName = show.roomId ?? `show_${show.id}`;
    if (!show.roomId) {
      await this.prisma.liveShow.update({
        where: { id: show.id },
        data: { roomId: roomName },
      });
    }

    // Identity is the JWT user — nobody can claim the seller's host role.
    // Hosting additionally requires a Seller account (a legacy Buyer row
    // that somehow owns a show must upgrade via /auth/become-seller).
    const isHost = user.id === show.sellerId;
    if (isHost && user.accountType !== 'SELLER') {
      throw new ForbiddenException(
        'Seller account required to host. Upgrade via POST /auth/become-seller.',
      );
    }
    const role: LiveKitRole = isHost ? 'host' : 'viewer';

    const at = new AccessToken(apiKey, apiSecret, {
      identity: user.id,
      name: user.name ?? undefined,
      ttl: TOKEN_TTL,
    });
    at.addGrant({
      roomJoin: true,
      room: roomName,
      // Host publishes camera+mic; viewers are subscribe-only. Chat/bids go
      // over the Socket.IO gateway, so viewers don't need data publish.
      canPublish: isHost,
      canSubscribe: true,
      canPublishData: isHost,
    });

    return {
      url,
      token: await at.toJwt(),
      roomName,
      role,
      identity: user.id,
    };
  }
}
