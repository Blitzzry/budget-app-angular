import { Injectable } from '@angular/core';
import { CategoryInterface, CategoryRow, presetCategoryInterface } from '../models/category.model';
import { SupabaseService } from './supabase.service';

@Injectable({ providedIn: 'root' })

export class CategoriesRepository {
    constructor(private supabaseService: SupabaseService) { }
    private mapToCategory(row: Omit<CategoryRow, 'assignedAmount'>): CategoryInterface {
        return {
            id: row.id,
            name: row.name,
            percentage: row.percentage,
            isLocked: row.locked,
            assignedAmount: row.assigned_amount,
            iconName: row.icon_name,
        };
    }
    private mapToRow(changes: Partial<CategoryInterface>): Partial<CategoryRow> {
        const row: Partial<CategoryRow> = {};
        if (changes.name !== undefined) {
            row.name = changes.name
        };
        if (changes.percentage !== undefined) {
            row.percentage = changes.percentage
        };
        if (changes.isLocked !== undefined) {
            row.locked = changes.isLocked
        };
        if (changes.iconName !== undefined) {
            row.icon_name = changes.iconName
        };
        return row;
    }
    async getAllCats(): Promise<CategoryInterface[]> {
        const { data, error } = await this.supabaseService.client
            .from('categories')
            .select('*');
        if (error) throw error;
        return (data ?? []).map((row: CategoryRow) => this.mapToCategory(row));
    }

    async getAllPresets(): Promise<presetCategoryInterface[]> {
        const { data, error } = await this.supabaseService.client
            .from('preset_cats')
            .select('*')
        if (error) throw error;
        return (data ?? [])
    }

    /** Inserta y devuelve la fila guardada: su id lo genera la base de datos. */
    async create(category: Omit<CategoryInterface, 'id' | 'assignedAmount'>): Promise<CategoryInterface> {
        const [created] = await this.createMany([category]);
        return created;
    }

    /** Inserta varias en una sola petición, en el mismo orden, con los ids de la base de datos. */
    async createMany(categories: Omit<CategoryInterface, 'id' | 'assignedAmount'>[]): Promise<CategoryInterface[]> {
        if (categories.length === 0) return [];
        const { data, error } = await this.supabaseService.client
            .from('categories')
            .insert(categories.map(category => ({
                name: category.name,
                percentage: category.percentage,
                locked: category.isLocked,
                icon_name: category.iconName,
            })))
            .select()

        if (error) throw error;
        return (data ?? []).map((row: CategoryRow) => this.mapToCategory(row));
    }
    async update(changes: Partial<Omit<CategoryInterface, 'assignedAmount'>>, id: string): Promise<CategoryInterface> {
        const { data, error } = await this.supabaseService.client
            .from('categories')
            .update(this.mapToRow(changes))
            .eq('id', id)
            .select()
            .maybeSingle()
        if (error) throw error;
        // Sin fila: la categoría ya no existe en el servidor (borrada en otra pestaña).
        if (!data) throw new Error(`La categoría ${id} no existe en el servidor`);
        return this.mapToCategory(data as CategoryRow);
    }
    async deleteCat(id: string): Promise<void> {
        const { error } = await this.supabaseService.client
            .from('categories')
            .delete()
            .eq('id', id)
        if (error) throw error;
    }

    async deleteMany(ids: string[]): Promise<void> {
        if (ids.length === 0) return;
        const { error } = await this.supabaseService.client
            .from('categories')
            .delete()
            .in('id', ids)
        if (error) throw error;
    }

    async deletePreset(id: string): Promise<void> {
        const { error } = await this.supabaseService.client
            .from('preset_cats')
            .delete()
            .eq('preset_id', id)
        if (error) throw error;
    }

    async createPreset(presetId: string, preset_name: string, category: CategoryInterface[]): Promise<presetCategoryInterface[]> {
        const { data, error } = await this.supabaseService.client
            .from('preset_cats')
            .insert({
                preset_id: presetId,
                preset_name: preset_name,
                categories: category,
            })
            .select()
            .single()
        if (error) throw error;
        return data;
    }
}