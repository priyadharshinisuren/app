import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

// Demo login password for all seeded accounts (documented in README).
// Local/demo only — never seed known passwords in production.
export const DEMO_PASSWORD = 'shopon123';

const SHOW_TITLE = 'Sneaker drop — auctions starting at ₹1!';
const PRODUCT_TITLE = 'Retro Runner Sneakers — Size 9';
// Long enough to join from two clients and bid against each other.
// Re-run the seed to refresh it once it ends.
const AUCTION_MINUTES = 10;

async function upsertUser(
  email: string,
  name: string,
  passwordHash: string,
  accountType: 'BUYER' | 'SELLER' = 'BUYER',
) {
  const isSeller = accountType === 'SELLER';
  return prisma.user.upsert({
    where: { email },
    update: { name, passwordHash, isSeller, accountType },
    create: { name, email, passwordHash, isSeller, accountType },
  });
}

async function main() {
  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 10);
  const seller = await upsertUser(
    'seller@example.com',
    'Demo Seller',
    passwordHash,
    'SELLER',
  );
  await prisma.sellerProfile.upsert({
    where: { userId: seller.id },
    update: {},
    create: { userId: seller.id, shopName: 'kicks.kart', rating: 4.8 },
  });
  // Two buyers so two clients can bid against each other immediately.
  const buyer1 = await upsertUser('buyer1@example.com', 'Priya', passwordHash);
  const buyer2 = await upsertUser('buyer2@example.com', 'Arjun', passwordHash);

  // Reuse the demo product/show on re-runs instead of piling up duplicates.
  const product =
    (await prisma.product.findFirst({
      where: { sellerId: seller.id, title: PRODUCT_TITLE },
    })) ??
    (await prisma.product.create({
      data: {
        sellerId: seller.id,
        title: PRODUCT_TITLE,
        description: 'Deadstock, box included. Ships in 24h.',
        pricePaise: 499900,
        compareAtPaise: 799900,
        stock: 3,
        category: 'Sneakers',
      },
    }));

  const existingShow = await prisma.liveShow.findFirst({
    where: { sellerId: seller.id, title: SHOW_TITLE },
    orderBy: { createdAt: 'desc' },
  });
  const show = existingShow
    ? await prisma.liveShow.update({
        where: { id: existingShow.id },
        data: { status: 'LIVE', startedAt: new Date(), endedAt: null },
      })
    : await prisma.liveShow.create({
        data: {
          sellerId: seller.id,
          title: SHOW_TITLE,
          status: 'LIVE',
          startedAt: new Date(),
        },
      });

  await prisma.showProduct.updateMany({
    where: { showId: show.id },
    data: { isPinned: false },
  });
  await prisma.showProduct.upsert({
    where: { showId_productId: { showId: show.id, productId: product.id } },
    update: { isPinned: true },
    create: { showId: show.id, productId: product.id, isPinned: true },
  });

  // Fresh live auction if there isn't one still running.
  let auction = await prisma.auction.findFirst({
    where: { showId: show.id, status: 'LIVE', endsAt: { gt: new Date() } },
    orderBy: { createdAt: 'desc' },
  });
  if (!auction) {
    auction = await prisma.auction.create({
      data: {
        showId: show.id,
        productId: product.id,
        startPricePaise: 100, // ₹1
        currentPricePaise: 100,
        minIncrementPaise: 10000, // ₹100
        status: 'LIVE',
        endsAt: new Date(Date.now() + AUCTION_MINUTES * 60 * 1000),
      },
    });
  }

  // --- Seller dashboard demo data (idempotent) ---
  // Extra products + paid orders spread over the last 30 days, an ended
  // auction with bids, followers, and a scheduled show, so
  // GET /seller/dashboard (and the Sell-tab dashboard) isn't empty.
  const demoProducts = [
    { title: 'Grail Breaks Trading Card Pack', category: 'Trading Cards', pricePaise: 149900, stock: 40 },
    { title: 'Wireless Noise-Cancel Headphones', category: 'Electronics', pricePaise: 299900, stock: 15 },
    { title: 'Street Runner Sneakers — Size 8', category: 'Sneakers', pricePaise: 399900, stock: 8 },
  ];
  const extraProducts = [];
  for (const dp of demoProducts) {
    extraProducts.push(
      (await prisma.product.findFirst({
        where: { sellerId: seller.id, title: dp.title },
      })) ??
        (await prisma.product.create({
          data: { sellerId: seller.id, description: 'Demo dashboard product.', ...dp },
        })),
    );
  }
  const allProducts = [product, ...extraProducts];

  for (const buyer of [buyer1, buyer2]) {
    await prisma.follow.upsert({
      where: { followerId_followedId: { followerId: buyer.id, followedId: seller.id } },
      update: {},
      create: { followerId: buyer.id, followedId: seller.id },
    });
  }

  const existingOrders = await prisma.order.count({
    where: { sellerId: seller.id },
  });
  if (existingOrders === 0) {
    const day = 24 * 60 * 60 * 1000;
    // [daysAgo, buyer, productIndex, qty, status, source]
    const demoOrders: [number, typeof buyer1, number, number, string, string][] = [
      [0, buyer1, 1, 2, 'PAID', 'AUCTION'],
      [0, buyer2, 0, 1, 'SHIPPED', 'SHOP'],
      [1, buyer1, 2, 1, 'DELIVERED', 'VIDEO'],
      [2, buyer2, 1, 3, 'PAID', 'AUCTION'],
      [3, buyer1, 3, 1, 'SHIPPED', 'SHOP'],
      [5, buyer2, 0, 1, 'DELIVERED', 'AUCTION'],
      [6, buyer1, 1, 1, 'PAID', 'SHOP'],
      [9, buyer2, 2, 1, 'DELIVERED', 'SHOP'],
      [13, buyer1, 0, 1, 'DELIVERED', 'VIDEO'],
      [18, buyer2, 1, 2, 'DELIVERED', 'AUCTION'],
      [24, buyer1, 3, 1, 'DELIVERED', 'SHOP'],
      [0, buyer2, 1, 1, 'PENDING_PAYMENT', 'SHOP'],
    ];
    for (const [daysAgo, buyer, pi, qty, status, source] of demoOrders) {
      const prod = allProducts[pi];
      const createdAt = new Date(Date.now() - daysAgo * day - 3 * 60 * 60 * 1000);
      await prisma.order.create({
        data: {
          buyerId: buyer.id,
          sellerId: seller.id,
          status: status as never,
          subtotalPaise: prod.pricePaise * qty,
          shippingPaise: 0,
          totalPaise: prod.pricePaise * qty,
          createdAt,
          items: {
            create: {
              productId: prod.id,
              pricePaise: prod.pricePaise,
              quantity: qty,
              source: source as never,
            },
          },
          payments: {
            create: {
              provider: 'demo',
              status: status === 'PENDING_PAYMENT' ? 'PENDING' : 'SUCCEEDED',
              amountPaise: prod.pricePaise * qty,
            },
          },
        },
      });
    }
  }

  // Ended auction with bids (avg winning price / total bids on dashboard).
  const endedAuction = await prisma.auction.findFirst({
    where: { showId: show.id, status: 'ENDED' },
  });
  if (!endedAuction) {
    const ended = await prisma.auction.create({
      data: {
        showId: show.id,
        productId: extraProducts[0].id,
        startPricePaise: 100,
        currentPricePaise: 215000,
        minIncrementPaise: 10000,
        currentWinnerId: buyer1.id,
        status: 'ENDED',
        startsAt: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000),
        endsAt: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000 + 10 * 60 * 1000),
      },
    });
    await prisma.bid.createMany({
      data: [
        { auctionId: ended.id, userId: buyer2.id, amountPaise: 50000 },
        { auctionId: ended.id, userId: buyer1.id, amountPaise: 120000 },
        { auctionId: ended.id, userId: buyer2.id, amountPaise: 180000 },
        { auctionId: ended.id, userId: buyer1.id, amountPaise: 215000 },
      ],
    });
  }

  // Next scheduled show for the dashboard "up next" card.
  const NEXT_SHOW_TITLE = 'Friday Grail Breaks — $1 starts';
  const nextShow = await prisma.liveShow.findFirst({
    where: { sellerId: seller.id, title: NEXT_SHOW_TITLE, status: 'SCHEDULED' },
  });
  const scheduledAt = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000);
  if (nextShow) {
    await prisma.liveShow.update({
      where: { id: nextShow.id },
      data: { scheduledAt },
    });
  } else {
    await prisma.liveShow.create({
      data: {
        sellerId: seller.id,
        title: NEXT_SHOW_TITLE,
        status: 'SCHEDULED',
        scheduledAt,
      },
    });
  }

  // --- Richer discovery catalog (idempotent) ---
  // More sellers across categories with products, live/scheduled shows
  // (pinned product + auction) and shoppable videos, so Home/Explore/
  // search/feed have real data in every category tile.
  const catalogSellers = [
    {
      email: 'cardvault@example.com', name: 'Card Vault', shopName: 'cardvault_live',
      rating: 5.0, category: 'Trading Cards',
      products: [
        { title: 'Dragon Holo Card Pack — Sealed', description: 'Sealed pack, live break or ship sealed.', pricePaise: 49900, stock: 120 },
        { title: 'Holo Trading Card — Graded 9', description: 'Slabbed and authenticated.', pricePaise: 1250000, stock: 1 },
        { title: 'Grail Breaks Mystery Pack', description: 'One pack, one grail chase. Opened live.', pricePaise: 99900, compareAtPaise: 149900, stock: 80 },
      ],
      show: { title: '$1 START! GRAIL BREAKS', status: 'LIVE' as const, auctionStartPaise: 100 },
      videoCaption: '$1 start grail breaks — live now!',
    },
    {
      email: 'tech@example.com', name: 'Tech Trove', shopName: 'tech.trove',
      rating: 4.6, category: 'Electronics',
      products: [
        { title: 'Smart Watch Series 9 — GPS', description: 'AMOLED, 18h battery, sport band.', pricePaise: 2499900, compareAtPaise: 3199900, stock: 14 },
        { title: 'True Wireless Earbuds Pro', description: 'ANC, wireless charging case.', pricePaise: 499900, stock: 60 },
        { title: 'Mechanical Keyboard RGB', description: 'Hot-swap switches, aluminium frame.', pricePaise: 699900, stock: 22 },
      ],
      show: { title: 'HEADPHONE AUCTIONS LIVE', status: 'LIVE' as const, auctionStartPaise: 49900 },
      videoCaption: 'ANC headphones from ₹499 — auction night',
    },
    {
      email: 'retro@example.com', name: 'Retro Rack', shopName: 'retro.rack',
      rating: 4.9, category: 'Fashion',
      products: [
        { title: 'Vintage Denim Jacket (M)', description: '90s wash, one of one.', pricePaise: 189900, stock: 1 },
        { title: 'Pink Summer Dress — Size S', description: 'Breezy, tags on, try-on live.', pricePaise: 149900, compareAtPaise: 229900, stock: 9 },
        { title: 'Designer Sunglasses — Polarised', description: 'UV400, hard case included.', pricePaise: 299900, stock: 18 },
      ],
      show: { title: 'Thrift haul try-ons + $1 auctions', status: 'SCHEDULED' as const, auctionStartPaise: 100 },
      videoCaption: 'Thrift haul: this jacket though',
    },
    {
      email: 'glow@example.com', name: 'Glow Lab', shopName: 'glow.lab',
      rating: 4.7, category: 'Beauty',
      products: [
        { title: 'Vitamin C Serum 30ml', description: '15% L-ascorbic acid, fragrance free.', pricePaise: 89900, compareAtPaise: 129900, stock: 42 },
        { title: 'Ceramide Moisturiser 50ml', description: 'For dry, sensitive skin.', pricePaise: 64900, stock: 60 },
        { title: 'Glass Skin Toner 150ml', description: 'Hydrating, alcohol free.', pricePaise: 54900, stock: 75 },
      ],
      show: { title: 'Glow routine live — serums from ₹199', status: 'SCHEDULED' as const, auctionStartPaise: 19900 },
      videoCaption: 'My 2-week glow-up routine',
    },
  ];

  for (const cs of catalogSellers) {
    const catalogSeller = await upsertUser(cs.email, cs.name, passwordHash, 'SELLER');
    await prisma.sellerProfile.upsert({
      where: { userId: catalogSeller.id },
      update: { rating: cs.rating },
      create: { userId: catalogSeller.id, shopName: cs.shopName, rating: cs.rating },
    });
    for (const buyer of [buyer1, buyer2]) {
      await prisma.follow.upsert({
        where: { followerId_followedId: { followerId: buyer.id, followedId: catalogSeller.id } },
        update: {},
        create: { followerId: buyer.id, followedId: catalogSeller.id },
      });
    }
    const catalogProducts = [];
    for (const cp of cs.products) {
      catalogProducts.push(
        (await prisma.product.findFirst({
          where: { sellerId: catalogSeller.id, title: cp.title },
        })) ??
          (await prisma.product.create({
            data: { sellerId: catalogSeller.id, category: cs.category, ...cp },
          })),
      );
    }
    // One extra sneakers product under the demo seller for shop depth.
    // (Created once; findFirst keeps re-runs idempotent.)

    const existingCatalogShow = await prisma.liveShow.findFirst({
      where: { sellerId: catalogSeller.id, title: cs.show.title },
      orderBy: { createdAt: 'desc' },
    });
    const catalogShow = existingCatalogShow
      ? await prisma.liveShow.update({
          where: { id: existingCatalogShow.id },
          data:
            cs.show.status === 'LIVE'
              ? { status: 'LIVE', startedAt: new Date(), endedAt: null }
              : {
                  status: 'SCHEDULED',
                  scheduledAt: new Date(Date.now() + 26 * 60 * 60 * 1000),
                },
        })
      : await prisma.liveShow.create({
          data: {
            sellerId: catalogSeller.id,
            title: cs.show.title,
            status: cs.show.status,
            startedAt: cs.show.status === 'LIVE' ? new Date() : null,
            scheduledAt:
              cs.show.status === 'SCHEDULED'
                ? new Date(Date.now() + 26 * 60 * 60 * 1000)
                : null,
          },
        });
    await prisma.showProduct.updateMany({
      where: { showId: catalogShow.id },
      data: { isPinned: false },
    });
    for (const [index, cp] of catalogProducts.entries()) {
      await prisma.showProduct.upsert({
        where: { showId_productId: { showId: catalogShow.id, productId: cp.id } },
        update: { isPinned: index === 0, pinOrder: index },
        create: {
          showId: catalogShow.id,
          productId: cp.id,
          isPinned: index === 0,
          pinOrder: index,
        },
      });
    }
    if (cs.show.status === 'LIVE') {
      const liveAuction = await prisma.auction.findFirst({
        where: { showId: catalogShow.id, status: 'LIVE', endsAt: { gt: new Date() } },
      });
      if (!liveAuction) {
        await prisma.auction.create({
          data: {
            showId: catalogShow.id,
            productId: catalogProducts[0].id,
            startPricePaise: cs.show.auctionStartPaise,
            currentPricePaise: cs.show.auctionStartPaise,
            minIncrementPaise: 10000,
            status: 'LIVE',
            endsAt: new Date(Date.now() + AUCTION_MINUTES * 60 * 1000),
          },
        });
      }
    }
    const existingVideo = await prisma.video.findFirst({
      where: { sellerId: catalogSeller.id, caption: cs.videoCaption },
    });
    if (!existingVideo) {
      await prisma.video.create({
        data: {
          sellerId: catalogSeller.id,
          productId: catalogProducts[0].id,
          // TODO: real upload/transcoding; placeholder until then.
          playbackUrl: `demo://shopon/videos/${cs.shopName}`,
          caption: cs.videoCaption,
          viewCount: 12000,
          likeCount: 1800,
        },
      });
    }
  }

  // Extra demo-seller products + a video so Sneakers/Explore are deep too.
  const courtClassic =
    (await prisma.product.findFirst({
      where: { sellerId: seller.id, title: 'Court Classic Sneakers — Size 8' },
    })) ??
    (await prisma.product.create({
      data: {
        sellerId: seller.id,
        title: 'Court Classic Sneakers — Size 8',
        description: 'Worn once, like new.',
        pricePaise: 349900,
        stock: 2,
        category: 'Sneakers',
      },
    }));
  const sneakerVideo = await prisma.video.findFirst({
    where: { sellerId: seller.id, caption: 'Sneaker drop — auctions starting at ₹1!' },
  });
  if (!sneakerVideo) {
    await prisma.video.create({
      data: {
        sellerId: seller.id,
        productId: courtClassic.id,
        playbackUrl: 'demo://shopon/videos/kicks.kart',
        caption: 'Sneaker drop — auctions starting at ₹1!',
        viewCount: 34000,
        likeCount: 3421,
      },
    });
  }

  // --- Auction-closing demo (idempotent) ---
  // A short auction on its own show so the closing sweep can be watched:
  // join the show, bid, and ~60s after seeding the sweep closes it,
  // creates the winner order (PENDING_PAYMENT), notifies winner+seller,
  // and broadcasts auction_ended. Re-run the seed for a fresh one.
  // (Bids inside the final 10s extend it +10s — anti-sniping.)
  const CLOSING_SHOW_TITLE = 'Closing demo — 60 second auction';
  const closingProduct =
    (await prisma.product.findFirst({
      where: { sellerId: seller.id, title: 'Closing Demo Sneakers — Size 10' },
    })) ??
    (await prisma.product.create({
      data: {
        sellerId: seller.id,
        title: 'Closing Demo Sneakers — Size 10',
        description: 'Demo lot for watching an auction close.',
        pricePaise: 399900,
        stock: 5,
        category: 'Sneakers',
      },
    }));
  const existingClosingShow = await prisma.liveShow.findFirst({
    where: { sellerId: seller.id, title: CLOSING_SHOW_TITLE },
    orderBy: { createdAt: 'desc' },
  });
  const closingShow = existingClosingShow
    ? await prisma.liveShow.update({
        where: { id: existingClosingShow.id },
        data: { status: 'LIVE', startedAt: new Date(), endedAt: null },
      })
    : await prisma.liveShow.create({
        data: {
          sellerId: seller.id,
          title: CLOSING_SHOW_TITLE,
          status: 'LIVE',
          startedAt: new Date(),
        },
      });
  await prisma.showProduct.upsert({
    where: {
      showId_productId: { showId: closingShow.id, productId: closingProduct.id },
    },
    update: { isPinned: true },
    create: { showId: closingShow.id, productId: closingProduct.id, isPinned: true },
  });
  let closingAuction = await prisma.auction.findFirst({
    where: { showId: closingShow.id, status: 'LIVE', endsAt: { gt: new Date() } },
    orderBy: { createdAt: 'desc' },
  });
  if (!closingAuction) {
    closingAuction = await prisma.auction.create({
      data: {
        showId: closingShow.id,
        productId: closingProduct.id,
        startPricePaise: 100, // ₹1
        currentPricePaise: 100,
        minIncrementPaise: 10000, // ₹100
        status: 'LIVE',
        endsAt: new Date(Date.now() + 60 * 1000),
      },
    });
  }

  const [sellerCount, productCount, showCount, videoCount] = await Promise.all([
    prisma.user.count({ where: { accountType: 'SELLER' } }),
    prisma.product.count({ where: { status: 'ACTIVE' } }),
    prisma.liveShow.count({ where: { status: { in: ['LIVE', 'SCHEDULED'] } } }),
    prisma.video.count(),
  ]);
  console.log(
    `Catalog: ${sellerCount} sellers, ${productCount} active products, ` +
      `${showCount} live/scheduled shows, ${videoCount} videos.`,
  );

  console.log('Seeded demo seller, two buyers, product, live show, live auction.');
  console.log('Demo logins (password for all: ' + DEMO_PASSWORD + '):');
  console.log(`  seller@example.com  (SELLER, Demo Seller) id=${seller.id}`);
  console.log(`  buyer1@example.com  (BUYER, Priya)        id=${buyer1.id}`);
  console.log(`  buyer2@example.com  (BUYER, Arjun)        id=${buyer2.id}`);
  console.log(`  showId:    ${show.id}`);
  console.log(`  productId: ${product.id}`);
  console.log(
    `  auctionId: ${auction.id}  endsAt: ${auction.endsAt.toISOString()}`,
  );
  console.log('');
  console.log(`  closingDemoShowId:    ${closingShow.id}`);
  console.log(
    `  closingDemoAuctionId: ${closingAuction.id}  endsAt: ${closingAuction.endsAt.toISOString()}`,
  );
  console.log(
    'Watch it close: join that show in the app (or run the smoke test ' +
      'with SMOKE_CLOSE=1), bid as a buyer, and within ~60s the sweep ' +
      'closes it — winner order + notifications + auction_ended. ' +
      'Re-run the seed for a fresh 60s auction.',
  );
  console.log('');
  console.log('Two-client socket smoke test (API running; logs in as the');
  console.log('two demo buyers automatically):');
  console.log(`  SHOW_ID=${show.id} npm run smoke:socket`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
