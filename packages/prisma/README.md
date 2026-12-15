# @hazeljs/prisma

**Prisma + HazelJS. Type-safe, no boilerplate.**

Repository pattern, `@Repository` decorator, DI integration. Full CRUD from your schema. Transactions, relations, pagination — the way you'd expect it to work.

[![npm version](https://img.shields.io/npm/v/@hazeljs/prisma.svg)](https://www.npmjs.com/package/@hazeljs/prisma)
[![npm downloads](https://img.shields.io/npm/dm/@hazeljs/prisma)](https://www.npmjs.com/package/@hazeljs/prisma)
[![License: Apache-2.0](https://img.shields.io/badge/License-Apache%202.0-blue.svg)](https://www.apache.org/licenses/LICENSE-2.0)

## Features

- 🎯 **Type-Safe Queries** - Full TypeScript support with Prisma
- 🏗️ **Repository Pattern** - Clean data access layer
- 🎨 **Decorator Support** - `@Repository` implies `@Injectable()` — one decorator does the job
- 🔄 **Transaction Support** - Built-in transaction management
- 📊 **Query Builder** - Fluent query interface
- 🔌 **Dependency Injection** - Seamless DI integration
- 🧪 **Testing Utilities** - Mock Prisma for testing
- 📈 **Connection Pooling** - Automatic connection management

## Decorator Convention

| Class type                            | Correct decorator                                         |
| ------------------------------------- | --------------------------------------------------------- |
| Repository (`extends BaseRepository`) | `@Repository({ model: '...' })` — implies `@Injectable()` |
| Service (business logic)              | `@Service()`                                              |
| Controller                            | `@Controller(...)`                                        |

## Installation

`@hazeljs/prisma` is built on Prisma ORM 6, so install the matching major of the Prisma CLI and client. Without a version, npm installs a newer Prisma major that does not accept the schema and commands shown below.

```bash
npm install @hazeljs/prisma @prisma/client@6
npm install -D prisma@6
```

## Quick Start

### 1. Initialize Prisma

```bash
npx prisma init
```

### 2. Define Schema

```prisma
// prisma/schema.prisma
generator client {
  provider = "prisma-client-js"
}

datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
}

model User {
  id        String   @id @default(uuid())
  email     String   @unique
  name      String
  posts     Post[]
  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt
}

model Post {
  id        String   @id @default(uuid())
  title     String
  content   String?
  published Boolean  @default(false)
  authorId  String
  author    User     @relation(fields: [authorId], references: [id])
  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt
}
```

### 3. Generate Prisma Client

```bash
npx prisma generate
npx prisma migrate dev --name init
```

### 4. Configure Module

```typescript
import { HazelModule } from '@hazeljs/core';
import { PrismaModule } from '@hazeljs/prisma';

@HazelModule({
  imports: [PrismaModule],
})
export class AppModule {}
```

`PrismaService` connects with the `DATABASE_URL` from your `.env` file, as set in the `datasource` block of the schema.

### 5. Create Repository

`@Repository` implies `@Injectable()` — no need to add both decorators.

```typescript
import { PrismaService, BaseRepository } from '@hazeljs/prisma';
import { Repository } from '@hazeljs/prisma';

@Repository({ model: 'user' })
export class UserRepository extends BaseRepository<User> {
  constructor(prisma: PrismaService) {
    super(prisma, 'user');
  }

  async findByEmail(email: string) {
    return this.prisma.user.findUnique({ where: { email } });
  }

  async findWithPosts(id: string) {
    return this.prisma.user.findUnique({
      where: { id },
      include: { posts: true },
    });
  }
}
```

### 6. Use in a Service

Use `@Service` for service classes — not `@Injectable`.

```typescript
import { Service } from '@hazeljs/core';

@Service()
export class UserService {
  constructor(private readonly userRepository: UserRepository) {}

  async create(data: { email: string; name: string }) {
    return this.userRepository.create(data);
  }

  async findAll() {
    return this.userRepository.findMany();
  }

  async findOne(id: string) {
    return this.userRepository.findOne({ id });
  }

  async update(id: string, data: Partial<User>) {
    return this.userRepository.update({ id }, data);
  }

  async delete(id: string) {
    return this.userRepository.delete({ id });
  }
}
```

## Base Repository

The `BaseRepository` provides common CRUD operations:

```typescript
class BaseRepository<T> {
  // Create
  create(data: Omit<T, 'id'>): Promise<T>;

  // Read
  findMany(): Promise<T[]>;
  findOne(where: WhereUniqueInput): Promise<T | null>;
  count(args?: unknown): Promise<number>;

  // Update
  update(where: WhereUniqueInput, data: UpdateInput): Promise<T>;

  // Delete
  delete(where: WhereUniqueInput): Promise<T>;
}
```

## Transactions

### Using PrismaService directly

```typescript
import { Service } from '@hazeljs/core';
import { PrismaService } from '@hazeljs/prisma';

@Service()
export class TransferService {
  constructor(private readonly prisma: PrismaService) {}

  async transfer(fromId: string, toId: string, amount: number) {
    return this.prisma.$transaction(async (tx) => {
      await tx.account.update({
        where: { id: fromId },
        data: { balance: { decrement: amount } },
      });

      await tx.account.update({
        where: { id: toId },
        data: { balance: { increment: amount } },
      });

      return tx.transaction.create({
        data: { fromId, toId, amount },
      });
    });
  }
}
```

### Using Repositories inside a transaction

```typescript
import { Service } from '@hazeljs/core';
import { PrismaService } from '@hazeljs/prisma';

@Service()
export class OrderService {
  constructor(
    private readonly orderRepository: OrderRepository,
    private readonly inventoryRepository: InventoryRepository,
    private readonly prisma: PrismaService
  ) {}

  async createOrder(userId: string, items: OrderItem[]) {
    return this.prisma.$transaction(async (tx) => {
      const order = await tx.order.create({
        data: { userId, items: { create: items } },
      });

      for (const item of items) {
        await tx.inventory.update({
          where: { productId: item.productId },
          data: { quantity: { decrement: item.quantity } },
        });
      }

      return order;
    });
  }
}
```

## Advanced Queries

### Relations

```typescript
@Repository({ model: 'user' })
export class UserRepository extends BaseRepository<User> {
  constructor(prisma: PrismaService) {
    super(prisma, 'user');
  }

  async findWithRelations(id: string) {
    return this.prisma.user.findUnique({
      where: { id },
      include: {
        posts: {
          where: { published: true },
          orderBy: { createdAt: 'desc' },
        },
        profile: true,
      },
    });
  }
}
```

### Pagination

```typescript
@Repository({ model: 'post' })
export class PostRepository extends BaseRepository<Post> {
  constructor(prisma: PrismaService) {
    super(prisma, 'post');
  }

  async findPaginated(page: number, limit: number) {
    const skip = (page - 1) * limit;
    const [posts, total] = await Promise.all([
      this.prisma.post.findMany({ skip, take: limit, orderBy: { createdAt: 'desc' } }),
      this.prisma.post.count(),
    ]);

    return {
      data: posts,
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }
}
```

### Filtering

```typescript
@Repository({ model: 'product' })
export class ProductRepository extends BaseRepository<Product> {
  constructor(prisma: PrismaService) {
    super(prisma, 'product');
  }

  async search(
    query: string,
    filters: {
      category?: string;
      minPrice?: number;
      maxPrice?: number;
      inStock?: boolean;
    }
  ) {
    return this.prisma.product.findMany({
      where: {
        AND: [
          {
            OR: [
              { name: { contains: query, mode: 'insensitive' } },
              { description: { contains: query, mode: 'insensitive' } },
            ],
          },
          filters.category ? { category: filters.category } : {},
          filters.minPrice ? { price: { gte: filters.minPrice } } : {},
          filters.maxPrice ? { price: { lte: filters.maxPrice } } : {},
          filters.inStock ? { stock: { gt: 0 } } : {},
        ],
      },
    });
  }
}
```

### Aggregations

```typescript
import { Service } from '@hazeljs/core';
import { PrismaService } from '@hazeljs/prisma';

@Service()
export class AnalyticsService {
  constructor(private readonly prisma: PrismaService) {}

  async getOrderStats() {
    return this.prisma.order.aggregate({
      _sum: { total: true },
      _avg: { total: true },
      _count: true,
      _max: { total: true },
      _min: { total: true },
    });
  }

  async getRevenueByMonth() {
    return this.prisma.$queryRaw`
      SELECT 
        DATE_TRUNC('month', "createdAt") as month,
        SUM(total) as revenue,
        COUNT(*) as orders
      FROM "Order"
      GROUP BY month
      ORDER BY month DESC
    `;
  }
}
```

## Query Extensions

Prisma ORM 6.14 removed the `$use` middleware API. Logging, soft deletes and similar hooks are written as [query extensions](https://www.prisma.io/docs/orm/v6/prisma-client/client-extensions/query) instead. `$extends` returns a new client that shares the connection of the injected `PrismaService`, so you can create it in a service constructor:

```typescript
import { Service } from '@hazeljs/core';
import { PrismaService } from '@hazeljs/prisma';

@Service()
export class AuditedUserService {
  private readonly db;

  constructor(prisma: PrismaService) {
    this.db = prisma
      .$extends({
        query: {
          $allModels: {
            async $allOperations({ model, operation, args, query }) {
              const before = Date.now();
              const result = await query(args);
              console.log(`Query ${model}.${operation} took ${Date.now() - before}ms`);
              return result;
            },
          },
        },
      })
      // Soft delete: assumes the User model has a `deletedAt DateTime?` field
      .$extends({
        query: {
          user: {
            async delete({ args }) {
              return prisma.user.update({
                where: args.where,
                data: { deletedAt: new Date() },
              });
            },
          },
        },
      });
  }

  async remove(id: string) {
    return this.db.user.delete({ where: { id } });
  }
}
```

## Seeding

```typescript
// prisma/seed.ts
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  await prisma.user.create({
    data: {
      email: 'alice@example.com',
      name: 'Alice',
      posts: { create: [{ title: 'First Post', content: 'Hello World!', published: true }] },
    },
  });
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
```

Add to `package.json`:

```json
{
  "prisma": {
    "seed": "ts-node prisma/seed.ts"
  }
}
```

Run seed:

```bash
npx prisma db seed
```

## Migration Commands

```bash
npx prisma migrate dev --name add_user_role
npx prisma migrate deploy
npx prisma migrate reset
npx prisma generate
npx prisma studio
```

## Links

- [Prisma docs](https://www.prisma.io/docs)
- [HazelJS](https://hazeljs.ai)
- [GitHub](https://github.com/hazel-js/hazeljs)

## License

Apache 2.0 © [HazelJS](https://hazeljs.ai)
