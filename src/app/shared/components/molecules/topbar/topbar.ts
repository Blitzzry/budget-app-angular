import { Component, EventEmitter, Input, Output } from '@angular/core';
import { Icon } from '../../atoms/icon/icon';
import { Brand } from '../../atoms/brand/brand';

@Component({
  selector: 'app-topbar',
  imports: [Icon, Brand],
  templateUrl: './topbar.html',
  styleUrl: './topbar.css',
})
export class Topbar {
  @Input() isUserLogged: boolean = false
  @Input() userName?: string = ''
  /** Respaldo cuando la cuenta no tiene nombre guardado. */
  @Input() userEmail?: string = ''
  @Output() loginClick = new EventEmitter<void>();
  @Output() signUpClick = new EventEmitter<void>();
  @Output() signOutClick = new EventEmitter<void>();

  get displayName(): string {
    return this.userName?.trim() || this.userEmail?.trim() || 'Tu cuenta'
  }

  get initial(): string {
    return this.displayName.charAt(0).toLocaleUpperCase('es-CO')
  }
}
