import { Component, ElementRef, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../../../../core/services/auth.service';
import { Brand } from '../../../atoms/brand/brand';

@Component({
  selector: 'app-log-in-form',
  imports: [FormsModule, RouterLink, Brand],
  templateUrl: './log-in-form.html',
  styleUrl: '../auth.css',
})
export class LogInForm {
  constructor(public authService: AuthService, private router: Router) { }

  email: string = '';
  password: string = '';
  /** Mensaje junto al formulario; null cuando no hay error. */
  readonly error = signal<string | null>(null)
  /** Hay una petición en curso: el botón se desactiva para no enviar dos veces. */
  readonly loading = signal(false)

  private readonly emailInput = viewChild<ElementRef<HTMLInputElement>>('emailInput')

  async logIn(email: string, password: string) {
    if (this.loading()) return
    if (!email.trim() || !password) {
      return this.fail('Escribe tu correo y tu contraseña.')
    }
    this.loading.set(true)
    try {
      await this.authService.signIn(email.trim(), password)
      this.router.navigate([''])
    } catch {
      this.fail('Correo o contraseña incorrectos. Revísalos e inténtalo de nuevo.')
    } finally {
      this.loading.set(false)
    }
  }

  /** Muestra el error y lleva el foco al primer campo para corregirlo. */
  private fail(message: string) {
    this.error.set(message)
    this.emailInput()?.nativeElement.focus()
  }
}
