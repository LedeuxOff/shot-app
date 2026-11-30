import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { MENU_CATEGORIES, MENU_LIMITS, type OrgMenu, type OrgMenuItem } from '@shot/shared';
import { z } from 'zod';
import { ZodPipe } from '../../common/zod.pipe';
import { CurrentOrg, OrgAuthGuard, RequirePermission } from '../org-auth/org-auth.guard';
import type { OrgPrincipal } from '../org-auth/org-auth.types';
import { OrgMenuService } from './org-menu.service';

const ItemSchema = z.object({
  title: z.string().trim().min(1, 'Введите название').max(MENU_LIMITS.title, `Название — до ${MENU_LIMITS.title} символов`),
  category: z.enum(MENU_CATEGORIES),
  price: z
    .number()
    .int()
    .min(100, 'Цена — от 1 ₽')
    .max(MENU_LIMITS.maxPriceRub * 100, `Цена — до ${MENU_LIMITS.maxPriceRub.toLocaleString('ru-RU')} ₽`),
  volume: z.string().max(MENU_LIMITS.volume).nullish(),
  description: z.string().max(MENU_LIMITS.description, `Описание — до ${MENU_LIMITS.description} символов`).nullish(),
  available: z.boolean(),
});
const PatchSchema = ItemSchema.partial();

/** «Меню»: позиции, которые гости могут подарить в приложении */
@Controller('org/menu')
@UseGuards(OrgAuthGuard)
@RequirePermission('menu.manage')
export class OrgMenuController {
  constructor(private readonly menu: OrgMenuService) {}

  @Get()
  list(@CurrentOrg() org: OrgPrincipal): Promise<OrgMenu> {
    return this.menu.list(org.venueId);
  }

  @Post()
  create(@CurrentOrg() org: OrgPrincipal, @Body(new ZodPipe(ItemSchema)) body: z.infer<typeof ItemSchema>): Promise<OrgMenuItem> {
    return this.menu.create(org, body);
  }

  @Patch(':id')
  update(
    @CurrentOrg() org: OrgPrincipal,
    @Param('id') id: string,
    @Body(new ZodPipe(PatchSchema)) body: z.infer<typeof PatchSchema>,
  ): Promise<OrgMenuItem> {
    return this.menu.update(org, id, body);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@CurrentOrg() org: OrgPrincipal, @Param('id') id: string): Promise<void> {
    return this.menu.remove(org, id);
  }
}
