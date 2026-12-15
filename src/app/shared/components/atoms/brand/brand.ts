import { Component, Input } from '@angular/core';

/** Marca de Getter: mini barra de reparto + nombre. Igual en el topbar y en las páginas de cuenta. */
@Component({
  selector: 'app-brand',
  templateUrl: './brand.html',
  styleUrl: './brand.css',
  host: { '[class.brand-lg]': "size === 'lg'" },
})
export class Brand {
  @Input() size: 'md' | 'lg' = 'md';
}
