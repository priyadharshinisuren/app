import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
  // Dev-friendly CORS so a phone on the LAN can reach REST + Socket.IO.
  // TODO: restrict origins before production.
  app.enableCors({ origin: '*', methods: ['GET', 'POST', 'PATCH', 'DELETE'] });
  const port = process.env.PORT ?? 3000;
  // 0.0.0.0 so physical phones on the same Wi-Fi can connect via LAN IP.
  await app.listen(port, '0.0.0.0');
  console.log(`ShopOn API listening on http://localhost:${port}`);
  console.log('On a physical phone, use http://<your-computer-LAN-IP>:' + port);
}

bootstrap();
