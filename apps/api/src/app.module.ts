import { Module } from '@nestjs/common';
import { PrismaModule } from './prisma/prisma.module';
import { RedisModule } from './redis/redis.module';
import { CommonModule } from './common/common.module';
import { OrgAuthModule } from './modules/org-auth/org-auth.module';
import { AuditModule } from './modules/audit/audit.module';
import { GiftsModule } from './modules/gifts/gifts.module';
import { MenuModule } from './modules/menu/menu.module';
import { StaffModule } from './modules/staff/staff.module';
import { StorageModule } from './modules/storage/storage.module';
import { VenueModule } from './modules/venue/venue.module';
import { EventsModule } from './modules/events/events.module';
import { ReviewsModule } from './modules/reviews/reviews.module';
import { PostsModule } from './modules/posts/posts.module';
import { JoinModule } from './modules/join/join.module';
import { GeoModule } from './modules/geo/geo.module';
import { AdminModule } from './modules/admin/admin.module';
import { HealthModule } from './modules/health/health.module';
import { SettingsModule } from './modules/settings/settings.module';
import { PaymentsModule } from './modules/payments/payments.module';
import { FinanceModule } from './modules/finance/finance.module';
import { OverviewModule } from './modules/overview/overview.module';
import { BookingsModule } from './modules/bookings/bookings.module';
import { SubscriptionModule } from './modules/subscription/subscription.module';
import { PromoModule } from './modules/promo/promo.module';
import { RatingModule } from './modules/rating/rating.module';
import { PromotionModule } from './modules/promotion/promotion.module';
import { PushModule } from './modules/push/push.module';
import { AppAuthModule } from './modules/app-auth/app-auth.module';
import { AppFeedModule } from './modules/app-feed/app-feed.module';

/**
 * Модульный монолит. Правило: модуль работает только со своими таблицами,
 * к чужим данным — через экспортированный сервис другого модуля или через события.
 * Тогда любой модуль можно вынести в отдельный сервис без переписывания остальных.
 *
 * План модулей: auth, users, venues, members (сотрудники заведений + ActionLog),
 * menu, gifts, payments, checkins, feed, chat (WebSocket-шлюз), reviews, events,
 * moderation, admin, notifications (очередь BullMQ).
 */
@Module({
  imports: [PrismaModule, RedisModule, CommonModule, HealthModule, SettingsModule, AuditModule, OrgAuthModule, GiftsModule, MenuModule, StaffModule, StorageModule, VenueModule, EventsModule, ReviewsModule, PostsModule, JoinModule, GeoModule, AdminModule, PaymentsModule, FinanceModule, OverviewModule, BookingsModule, SubscriptionModule, PromoModule, RatingModule, PromotionModule, PushModule, AppAuthModule, AppFeedModule],
})
export class AppModule {}
