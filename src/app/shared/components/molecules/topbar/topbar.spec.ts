import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Topbar } from './topbar';
import { provideFakeBackend } from '../../../../../testing/fakes';

describe('Topbar', () => {
  let fixture: ComponentFixture<Topbar>;
  let el: HTMLElement;

  async function render(inputs: Record<string, unknown> = {}) {
    for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
    fixture.detectChanges();
    await fixture.whenStable();
  }

  const button = (text: string) =>
    [...el.querySelectorAll('button')].find(item => item.textContent!.trim() === text)!;

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [Topbar], providers: provideFakeBackend() });
    fixture = TestBed.createComponent(Topbar);
    el = fixture.nativeElement;
  });

  it('sin sesión ofrece iniciar sesión y registrarse', async () => {
    const login = vi.fn();
    const signUp = vi.fn();
    fixture.componentInstance.loginClick.subscribe(login);
    fixture.componentInstance.signUpClick.subscribe(signUp);
    await render();

    button('Inicia sesión').click();
    button('Regístrate').click();

    expect(login).toHaveBeenCalledTimes(1);
    expect(signUp).toHaveBeenCalledTimes(1);
    expect(button('Cerrar sesión')).toBeUndefined();
    expect(el.querySelector('.guest-chip')!.textContent!.trim()).toBe('Modo invitado');
  });

  it('con sesión muestra el nombre y "Cerrar sesión"', async () => {
    const signOut = vi.fn();
    fixture.componentInstance.signOutClick.subscribe(signOut);
    await render({ isUserLogged: true, userName: 'QA' });

    button('Cerrar sesión').click();

    expect(signOut).toHaveBeenCalledTimes(1);
    expect(button('Inicia sesión')).toBeUndefined();
  });

  it('muestra la inicial y el nombre de la cuenta', async () => {
    await render({ isUserLogged: true, userName: 'camilo' });

    expect(el.querySelector('.avatar')!.textContent!.trim()).toBe('C');
    expect(el.querySelector('.account-name')!.textContent!.trim()).toBe('camilo');
  });

  it('sin nombre usa el correo', async () => {
    await render({ isUserLogged: true, userName: '', userEmail: 'qa@example.com' });

    expect(el.querySelector('.account-name')!.textContent!.trim()).toBe('qa@example.com');
    expect(el.querySelector('.avatar')!.textContent!.trim()).toBe('Q');
  });

  it('"Cerrar sesión" conserva su nombre accesible aunque en móvil solo se vea el ícono', async () => {
    await render({ isUserLogged: true, userName: 'QA' });

    expect(button('Cerrar sesión').getAttribute('aria-label')).toBe('Cerrar sesión');
  });
});
