import { Injectable, computed, signal } from '@angular/core';
import { User } from '@supabase/supabase-js';
import { SupabaseService } from './supabase.service';

@Injectable({ providedIn: 'root' })
export class AuthService {
    constructor(private supabaseService: SupabaseService) {
        const auth = this.supabaseService.client.auth;
        auth.getSession()
            .then(({ data }) => this.setUser(data.session?.user ?? null))
            .catch(() => this.setUser(null))
            .finally(() => this.ready.set(true));
        // Mantiene la sesión al día: expiración, cierre en otra pestaña, refresco del token.
        auth.onAuthStateChange((_event, session) => this.setUser(session?.user ?? null));
    }
    currentUser = signal<User | null>(null);
    userIsLoggedIn = computed(() => this.currentUser() !== null);
    /**
     * false hasta saber si hay sesión. Antes de eso no se cargan datos: así no se
     * muestran (ni se guardan) las categorías del invitado a un usuario con sesión.
     */
    ready = signal(false);

    /** Solo cambia la señal si cambia el usuario (el refresco del token no recarga nada). */
    private setUser(user: User | null) {
        if (this.currentUser()?.id !== user?.id) this.currentUser.set(user);
    }

    async signUp(name: string, email: string, password: string) {
        const { data, error } = await this.supabaseService.client.auth.signUp({
            email,
            password,
            options: {
                data: { name }
            },
        });
        if (error) throw error;
        this.setUser(data.user);
        return data.user;
    }
    async signIn(email: string, password: string) {
        const { data, error } = await this.supabaseService.client.auth.signInWithPassword({
            email,
            password,
        });
        if (error) throw error;
        this.setUser(data.user);
        return data.user;
    }
    async signOut() {
        const { error } = await this.supabaseService.client.auth.signOut();
        if (error) throw error;
        this.setUser(null);
    }
}
