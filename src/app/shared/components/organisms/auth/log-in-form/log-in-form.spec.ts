import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { LogInForm } from './log-in-form';
import { fakeAuth, provideFakeBackend } from '../../../../../../testing/fakes';

describe('LogInForm', () => {
  let fixture: ComponentFixture<LogInForm>;
  let component: LogInForm;
  let el: HTMLElement;

  async function render() {
    fixture.changeDetectorRef.markForCheck();
    fixture.detectChanges();
    await fixture.whenStable();
  }

  beforeEach(async () => {
    TestBed.configureTestingModule({
      imports: [LogInForm],
      providers: [...provideFakeBackend(), provideRouter([])],
    });
    fixture = TestBed.createComponent(LogInForm);
    component = fixture.componentInstance;
    el = fixture.nativeElement;
    await render();
  });

  it('cada campo tiene su etiqueta', () => {
    expect(el.querySelector('label[for="login-email"]')).not.toBeNull();
    expect(el.querySelector('label[for="login-password"]')).not.toBeNull();
    expect(el.querySelector('#login-password')!.getAttribute('type')).toBe('password');
  });

  it('con credenciales correctas entra y vuelve al inicio', async () => {
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

    await component.logIn('qa@example.test', 'secreto');

    expect(fakeAuth().signIn).toHaveBeenCalledWith('qa@example.test', 'secreto');
    expect(navigate).toHaveBeenCalledWith(['']);
  });

  it('con credenciales incorrectas muestra el error y no navega', async () => {
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate');
    fakeAuth().signIn.mockRejectedValueOnce(new Error('Invalid login'));

    await component.logIn('qa@example.test', 'mal');
    await render();

    expect(navigate).not.toHaveBeenCalled();
    expect(el.querySelector('[role=alert]')!.textContent).toContain('Correo o contraseña incorrectos.');
    expect(document.activeElement).toBe(el.querySelector('#login-email'));
  });

  it('sin correo o contraseña avisa sin llamar al servidor', async () => {
    await component.logIn('  ', '');
    await render();

    expect(fakeAuth().signIn).not.toHaveBeenCalled();
    expect(el.querySelector('[role=alert]')!.textContent).toContain('Escribe tu correo y tu contraseña.');
  });

  it('mientras entra desactiva el botón y no envía dos veces', async () => {
    let finish!: () => void;
    fakeAuth().signIn.mockImplementationOnce(() => new Promise(resolve => { finish = () => resolve(null); }));
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

    const first = component.logIn('qa@example.test', 'secreto');
    await component.logIn('qa@example.test', 'secreto');
    await render();
    const button = el.querySelector<HTMLButtonElement>('button[type=submit]')!;

    expect(button.disabled).toBe(true);
    expect(button.textContent!.trim()).toBe('Entrando…');
    expect(fakeAuth().signIn).toHaveBeenCalledTimes(1);

    finish();
    await first;
  });

  it('ofrece volver al presupuesto sin iniciar sesión', () => {
    expect(el.querySelector('a.back-link')!.getAttribute('href')).toBe('/');
  });

  it('enlaza al registro', () => {
    expect(el.querySelector('a[href="/signUp"]')).not.toBeNull();
  });
});
