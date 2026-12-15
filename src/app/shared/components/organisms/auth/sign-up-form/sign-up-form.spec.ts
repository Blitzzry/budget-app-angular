import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { SignUpForm } from './sign-up-form';
import { fakeAuth, fakeUser, provideFakeBackend } from '../../../../../../testing/fakes';

describe('SignUpForm', () => {
  let fixture: ComponentFixture<SignUpForm>;
  let component: SignUpForm;
  let el: HTMLElement;

  async function render() {
    fixture.changeDetectorRef.markForCheck();
    fixture.detectChanges();
    await fixture.whenStable();
  }

  function fill(values: Partial<Pick<SignUpForm, 'name' | 'email' | 'password' | 'confirmPassword'>>) {
    Object.assign(component, { name: 'QA', email: 'qa@example.test', password: 'secreto', confirmPassword: 'secreto', ...values });
  }

  const errorText = (id: string) => el.querySelector(`#${id}`)!.textContent!.trim();

  beforeEach(async () => {
    TestBed.configureTestingModule({
      imports: [SignUpForm],
      providers: [...provideFakeBackend(), provideRouter([])],
    });
    fixture = TestBed.createComponent(SignUpForm);
    component = fixture.componentInstance;
    el = fixture.nativeElement;
    await render();
  });

  it('si las contraseñas no coinciden avisa junto al campo y no registra', async () => {
    fill({ confirmPassword: 'otra-cosa' });
    await component.signUp();
    await render();

    expect(fakeAuth().signUp).not.toHaveBeenCalled();
    expect(errorText('signup-confirm-error')).toContain('Las contraseñas no coinciden.');
    expect(document.activeElement).toBe(el.querySelector('#signup-confirm'));
  });

  it('exige el mínimo de caracteres antes de enviar', async () => {
    fill({ password: '123', confirmPassword: '123' });
    await component.signUp();
    await render();

    expect(fakeAuth().signUp).not.toHaveBeenCalled();
    expect(errorText('signup-password-error')).toContain('al menos 6 caracteres');
  });

  it('valida nombre y correo', async () => {
    fill({ name: '  ' });
    await component.signUp();
    await render();
    expect(errorText('signup-name-error')).toBe('Escribe tu nombre.');

    fill({ email: 'no-es-correo' });
    await component.signUp();
    await render();
    expect(errorText('signup-email-error')).toContain('correo válido');
    expect(fakeAuth().signUp).not.toHaveBeenCalled();
  });

  it('con datos válidos registra con el nombre y vuelve al inicio', async () => {
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    fill({ name: ' QA ', email: ' qa@example.test ' });

    await component.signUp();

    expect(fakeAuth().signUp).toHaveBeenCalledWith('QA', 'qa@example.test', 'secreto');
    expect(navigate).toHaveBeenCalledWith(['']);
  });

  it('si el correo ya existe lo dice en el campo del correo', async () => {
    fakeAuth().signUp.mockRejectedValueOnce(new Error('User already registered'));
    fill({});

    await component.signUp();
    await render();

    expect(errorText('signup-email-error')).toContain('Ya existe una cuenta con ese correo');
  });

  it('con sesión iniciada ofrece volver al presupuesto en vez del formulario', async () => {
    fakeAuth().currentUser.set(fakeUser());
    await render();

    expect(el.querySelector('form')).toBeNull();
    expect(el.querySelector('h1')!.textContent).toContain('Ya tienes la sesión iniciada');
    expect([...el.querySelectorAll('a')].some(a => a.textContent!.includes('Ir a mi presupuesto'))).toBe(true);
  });
});
