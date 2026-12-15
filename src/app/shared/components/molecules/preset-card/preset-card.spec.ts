import { ComponentFixture, TestBed } from '@angular/core/testing';
import { PresetCard } from './preset-card';
import { BudgetService, MAX_USER_PRESETS } from '../../../../core/services/budget.service';
import { provideFakeBackend, settle } from '../../../../../testing/fakes';

describe('PresetCard', () => {
  let fixture: ComponentFixture<PresetCard>;
  let component: PresetCard;
  let service: BudgetService;
  let el: HTMLElement;

  async function render() {
    fixture.changeDetectorRef.markForCheck();
    fixture.detectChanges();
    await fixture.whenStable();
  }

  const presetItems = () => [...el.querySelectorAll<HTMLLIElement>('.preset')];
  const names = () => service.categories().map(cat => cat.name);

  beforeEach(async () => {
    localStorage.clear();
    TestBed.configureTestingModule({ imports: [PresetCard], providers: provideFakeBackend() });
    service = TestBed.inject(BudgetService);
    await settle();
    fixture = TestBed.createComponent(PresetCard);
    component = fixture.componentInstance;
    el = fixture.nativeElement;
    await render();
  });

  it('muestra el preset de ejemplo marcado "En uso" con su resumen', () => {
    const [example] = presetItems();

    expect(example.querySelector('.preset-name')!.textContent).toContain('Presupuesto básico');
    expect(example.querySelector('.chip')!.textContent).toBe('En uso');
    expect(example.querySelector('.preset-summary')!.textContent).toBe('5 categorías · 100%');
    expect(example.querySelectorAll('.preset-seg')).toHaveLength(5);
    // El preset en uso no ofrece "Usar" ni se puede borrar.
    expect(example.querySelector('.use-btn')).toBeNull();
    expect(example.querySelector('[data-delete]')).toBeNull();
  });

  it('la barra describe el reparto para lectores de pantalla', () => {
    const bar = presetItems()[0].querySelector('.preset-bar')!;
    expect(bar.getAttribute('aria-label')).toBe(
      'Reparto: Ahorro 20%, Emergencia 10%, Gastos Hogar 25%, Transporte 15%, Gustos propios 30%');
  });

  it('guarda el reparto actual con el nombre escrito', async () => {
    component.presetName = 'Quincena';
    component.save();
    await render();

    expect(presetItems()).toHaveLength(2);
    expect(presetItems()[1].querySelector('.preset-name')!.textContent).toContain('Quincena');
    expect(el.querySelector('.preset-count')!.textContent!.trim()).toBe(`1/${MAX_USER_PRESETS}`);
    expect(component.presetName).toBe('');
  });

  it('usar un preset reemplaza las categorías y permite deshacer', async () => {
    await service.savePreset('Original');
    await service.replaceCategories([
      { id: 'x', name: 'Solo una', percentage: 100, isLocked: false, assignedAmount: 0, iconName: 'food' },
    ]);
    await render();
    const before = names();

    await component.apply(component.presets()[1]);
    await render();
    expect(names()).toEqual(['Ahorro', 'Emergencia', 'Gastos Hogar', 'Transporte', 'Gustos propios']);
    expect(el.querySelector('.applied')!.textContent).toContain('Aplicaste Original');

    await component.undoApply();
    await render();
    expect(names()).toEqual(before);
    expect(el.querySelector('.applied')).toBeNull();
  });

  it('el aviso de "Deshacer" desaparece solo a los 8 s', async () => {
    await service.replaceCategories([
      { id: 'x', name: 'Otra', percentage: 100, isLocked: false, assignedAmount: 0, iconName: 'food' },
    ]);
    vi.useFakeTimers();
    try {
      await component.apply(component.presets()[0]);
      expect(component.lastApplied()).not.toBeNull();

      vi.advanceTimersByTime(8000);
      expect(component.lastApplied()).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('no aplica el preset que ya está en uso', async () => {
    const replace = vi.spyOn(service, 'replaceCategories');

    await component.apply(component.presets()[0]);

    expect(replace).not.toHaveBeenCalled();
  });

  it('borrar pide confirmación y se puede cancelar', async () => {
    await service.savePreset('Quincena');
    await render();
    const id = service.savedPresets()[0].preset_id;

    el.querySelector<HTMLButtonElement>(`[data-delete="${id}"]`)!.click();
    await render();
    expect(el.querySelector('.confirm-delete')!.getAttribute('aria-label')).toBe('Confirmar: eliminar preset Quincena');

    component.cancelDelete(id);
    await render();
    expect(el.querySelector('.confirm-delete')).toBeNull();
    expect(service.savedPresets()).toHaveLength(1);
  });

  it('confirmar el borrado lo elimina', async () => {
    await service.savePreset('Quincena');
    const id = service.savedPresets()[0].preset_id;
    component.askDelete(id);
    await render();

    el.querySelector<HTMLButtonElement>('.confirm-delete')!.click();
    await settle();

    expect(service.savedPresets()).toEqual([]);
  });

  it(`al llegar a ${MAX_USER_PRESETS} presets cambia el formulario por un aviso`, async () => {
    for (let i = 0; i < MAX_USER_PRESETS; i++) await service.savePreset(`P${i}`);
    await render();

    expect(el.querySelector('form.save-form')).toBeNull();
    expect(el.querySelector('.save-limit')!.textContent).toContain(`máximo de ${MAX_USER_PRESETS} presets`);
  });
});
