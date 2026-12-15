import { Component, ElementRef, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../../../../core/services/auth.service';
import { Brand } from '../../../atoms/brand/brand';

type Field = 'name' | 'email' | 'password' | 'confirm' | 'form'

@Component({
  selector: 'app-sign-up-form',
  imports: [FormsModule, RouterLink, Brand],
  templateUrl: './sign-up-form.html',
  styleUrl: '../auth.css',
})
export class SignUpForm {
  constructor(public authService: AuthService, private router: Router) { }

  /** Mínimo que exige Supabase por defecto. */
  readonly minPassword = 6

  name: string = '';
  email: string = '';
  password: string = '';
  confirmPassword: string = '';

  /** Un error a la vez, junto al campo que hay que corregir. */
  readonly error = signal<{ field: Field, message: string } | null>(null)
  readonly loading = signal(false)

  private readonly nameInput = viewChild<ElementRef<HTMLInputElement>>('nameInput')
  private readonly emailInput = viewChild<ElementRef<HTMLInputElement>>('emailInput')
  private readonly passwordInput = viewChild<ElementRef<HTMLInputElement>>('passwordInput')
  private readonly confirmInput = viewChild<ElementRef<HTMLInputElement>>('confirmInput')

  errorFor(field: Field): string {
    const current = this.error()
    return current?.field === field ? current.message : ''
  }

  clearError() {
    if (this.error()) this.error.set(null)
  }

  async signUp() {
    if (this.loading()) return
    const name = this.name.trim()
    const email = this.email.trim()

    if (!name) return this.fail('name', 'Escribe tu nombre.')
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return this.fail('email', 'Escribe un correo válido, por ejemplo ana@correo.com.')
    if (this.password.length < this.minPassword) {
      return this.fail('password', `La contraseña necesita al menos ${this.minPassword} caracteres.`)
    }
    if (this.password !== this.confirmPassword) {
      return this.fail('confirm', 'Las contraseñas no coinciden. Escríbela otra vez.')
    }

    this.loading.set(true)
    try {
      await this.authService.signUp(name, email, this.password)
      this.router.navigate([''])
    } catch (error) {
      const message = error instanceof Error ? error.message : ''
      if (/already registered|already exists/i.test(message)) {
        this.fail('email', 'Ya existe una cuenta con ese correo. Inicia sesión.')
      } else {
        this.fail('form', 'No pudimos crear la cuenta. Revisa tu conexión e inténtalo de nuevo.')
      }
    } finally {
      this.loading.set(false)
    }
  }

  /** Muestra el error junto al campo y lleva el foco ahí. */
  private fail(field: Field, message: string) {
    this.error.set({ field, message })
    const input = { name: this.nameInput, email: this.emailInput, password: this.passwordInput, confirm: this.confirmInput, form: null }[field]
    input?.()?.nativeElement.focus()
  }
}
