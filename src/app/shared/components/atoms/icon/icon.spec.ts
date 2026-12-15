import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Icon } from './icon';

describe('Icon', () => {
  let fixture: ComponentFixture<Icon>;

  async function render(name: Icon['name'], size?: string) {
    fixture.componentRef.setInput('name', name);
    if (size) fixture.componentRef.setInput('size', size);
    fixture.detectChanges();
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [Icon] });
    fixture = TestBed.createComponent(Icon);
  });

  it('es decorativo: los lectores de pantalla lo ignoran', async () => {
    const el = await render('lock');
    expect(el.getAttribute('aria-hidden')).toBe('true');
  });

  it('dibuja el SVG del ícono pedido', async () => {
    const el = await render('trash');
    expect(el.querySelector('svg.bi-trash')).not.toBeNull();
  });

  it('aplica el tamaño pedido y usa "base" si no existe', () => {
    const icon = fixture.componentInstance;
    icon.size = 'lg';
    expect(icon.sizeClasses).toBe('!w-16 !h-16 !text-4xl');
    icon.size = 'gigante';
    expect(icon.sizeClasses).toBe(icon.sizeClassesBuffer.base);
  });
});
