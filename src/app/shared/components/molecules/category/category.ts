import { Component, Input, Output, EventEmitter, OnInit, OnChanges, SimpleChanges, ElementRef } from '@angular/core';
import { Icon } from '../../atoms/icon/icon';
import { AnimatedNumber } from '../../atoms/animated-number/animated-number';
import { BudgetService } from '../../../../core/services/budget.service';
import { FormsModule } from '@angular/forms';
import { CategoryInterface } from '../../../../core/models/category.model';

@Component({
  selector: 'app-category',
  imports: [Icon, FormsModule, AnimatedNumber],
  templateUrl: './category.html',
  styleUrl: './category.css',
  host: { role: 'row' },
})
export class Category implements OnInit, OnChanges {
  constructor(public budgetService: BudgetService, private host: ElementRef<HTMLElement>) { }
  @Input() iconName: 'personal' | 'house' | 'health' | 'heart' | 'savings' | 'pencil-square' | 'lock' | 'arrow-up-circle' | 'arrow-down-circle' | 'plus' | 'shopping-cart' | 'food' | 'transport' | 'entertainment' | 'pencil' | 'trash' = 'shopping-cart';
  @Input() categoryName!: string;
  @Input() percentage!: number;
  @Input() isLocked: boolean = false;
  @Input() assignedAmount: number = 0;
  @Input() id!: string | number;
  @Input() totalBalance!: number;
  /** Color elegido (1–8). Sin valor, el servicio asigna uno. */
  @Input() color?: number;
  @Output() remove = new EventEmitter<string | number>();
  @Output() lock = new EventEmitter<string | number>();
  @Output() edit = new EventEmitter<{ id: string | number; category: CategoryInterface }>();
  @Output() name = new EventEmitter<string>();
  /** Nombres de la paleta validada (--series-1…8), en su orden. */
  readonly colorOptions = [
    { value: 1, label: 'Azul' },
    { value: 2, label: 'Naranja' },
    { value: 3, label: 'Verde azulado' },
    { value: 4, label: 'Mostaza' },
    { value: 5, label: 'Rosa' },
    { value: 6, label: 'Verde' },
    { value: 7, label: 'Lavanda' },
    { value: 8, label: 'Coral' },
  ];
  formatter = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 2 });
  displayAssignedValue: string = '';
  displayPercentageValue: string = '';
  total: number = 0;
  editing: boolean = false;
  /** Móvil: las acciones de la fila se muestran bajo el botón ⋯. */
  actionsOpen = false;
  locked: boolean = false;
  editedCategory: CategoryInterface = {
    id: 0,
    name: this.categoryName,
    percentage: this.percentage,
    isLocked: false,
    assignedAmount: this.assignedAmount,
    iconName: 'shopping-cart'
  };

  assigner(newPercentage: number, newAmount: number) {
    this.percentage = newPercentage;
    this.assignedAmount = newAmount;
    this.editedCategory.percentage = newPercentage;
    this.editedCategory.assignedAmount = newAmount;
    this.displayPercentageValue = this.formatter.format(newPercentage);
    this.displayAssignedValue = this.formatter.format(newAmount);

  }

  /** Color que se ve en la fila: el elegido mientras se edita, o el guardado. */
  rowColor(): string {
    if (this.editing && this.editedCategory.color) return `var(--series-${this.editedCategory.color})`;
    return this.budgetService.colorOf(this.id);
  }

  /** La paleta se abre solo si se pide: en la fila en edición ya hay bastante. */
  colorsOpen = false;

  colorLabel(): string {
    const chosen = this.colorOptions.find(option => option.value === this.editedCategory.color);
    return chosen?.label ?? 'Automático';
  }

  pickColor(color: number | undefined) {
    this.editedCategory.color = color;
  }

  /** Ancho del campo según lo escrito: los dígitos de Inter miden 1ch; + relleno y borde. */
  fieldWidth(value: string, minChars: number) {
    return `calc(${Math.max(minChars, (value ?? '').length + 1)}ch + 18px)`;
  }

  /** Porcentaje máximo que puede tomar esta fila sin pasar del 100% del balance. */
  private maxPercentage(): number {
    const own = this.budgetService.categories().find(cat => cat.id === this.id)?.percentage ?? 0;
    return Math.min(100, Math.max(0, this.budgetService.totalPercentage() + own));
  }

  onInput(event: Event) {
    const input = event.target as HTMLInputElement;
    const field = input.dataset['field'];
    const total = this.budgetService.totalBalance();
    const maxPercentage = this.maxPercentage();
    if (field === 'percentage') {
      const cleanString = input.value.replace(/[^\d,.]/g, '');
      if (cleanString !== input.value) input.value = cleanString;
      input.style.width = this.fieldWidth(input.value, 3);
      // En porcentajes no hay separador de miles: tanto "," como "." son decimales.
      let newPercentage = Number(cleanString.replace(',', '.')) || 0;
      if (newPercentage > maxPercentage) {
        newPercentage = maxPercentage;
        input.value = this.formatter.format(maxPercentage);
      }
      const newAmount = (newPercentage / 100) * total;
      this.assigner(newPercentage, newAmount);
    }
    if (field === 'assignedAmount') {
      const cleanString = input.value.replace(/[^\d,.]/g, '');
      if (cleanString !== input.value) input.value = cleanString;
      input.style.width = this.fieldWidth(input.value, 6);
      let newAmount = Number(cleanString.replace(/\./g, '').replace(',', '.')) || 0;
      const maxAmount = (maxPercentage / 100) * total;
      if (newAmount > maxAmount) {
        newAmount = maxAmount;
        input.value = this.formatter.format(maxAmount);
      }
      const newPercentage = total === 0 ? 0 : (newAmount / total) * 100;
      this.assigner(newPercentage, newAmount);
    }
  }

  onEditChange() {
    this.editing = !this.editing;
    this.colorsOpen = false;
    if (this.editing) {
      // Parte de los valores actuales (pueden haber cambiado por "Distribuir" o el candado).
      this.editedCategory = {
        id: this.id,
        name: this.categoryName,
        percentage: this.percentage,
        isLocked: this.isLocked,
        assignedAmount: this.assignedAmount,
        iconName: this.iconName,
        color: this.color
      };
      this.displayPercentageValue = this.formatter.format(this.percentage);
      this.displayAssignedValue = this.formatter.format(this.assignedAmount);
      // El botón "Editar" desaparece: el foco pasa al primer campo de la fila.
      setTimeout(() => this.host.nativeElement.querySelector<HTMLInputElement>('input')?.focus());
    } else {
      // Un nombre vacío no se guarda: se conserva el anterior.
      if (!this.editedCategory.name?.trim()) {
        this.editedCategory.name = this.categoryName;
      }
      this.editedCategory.name = this.editedCategory.name.trim();
      this.edit.emit({ id: this.id, category: { ...this.editedCategory } });
      this.actionsOpen = false;
    }
  }

  /** Sale de la edición sin guardar; los valores vuelven a los de la categoría. */
  cancelEdit() {
    const saved = this.budgetService.categories().find(cat => cat.id === this.id);
    if (saved) {
      this.percentage = saved.percentage;
      this.assignedAmount = saved.assignedAmount;
    }
    this.editing = false;
    this.actionsOpen = false;
    this.colorsOpen = false;
  }

  deleteCategory() {
    this.remove.emit(this.id);
  }

  lockCategory() {
    this.isLocked = !this.isLocked;
    this.lock.emit(this.id);
  }
  ngOnInit(): void {
    this.editedCategory = {
      id: this.id,
      name: this.categoryName,
      percentage: this.percentage,
      isLocked: this.isLocked,
      assignedAmount: this.assignedAmount,
      iconName: this.iconName
    };
  }
  ngOnChanges(changes: SimpleChanges) {
    if (this.editing) {
      if (changes['percentage']) {
        this.assignedAmount = this.percentage / 100 * this.budgetService.totalBalance();
        this.editedCategory.percentage = this.percentage;
        this.editedCategory.assignedAmount = this.assignedAmount;
        this.displayPercentageValue = this.formatter.format(this.percentage);
        this.displayAssignedValue = this.formatter.format(this.assignedAmount);
      }
      if (changes['assignedAmount']) {
        this.editedCategory.assignedAmount = this.assignedAmount;
        this.displayAssignedValue = this.formatter.format(this.assignedAmount);
      }
    }
  }
}