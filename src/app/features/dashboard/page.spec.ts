import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { Page } from './page';
import { fakeAuth, provideFakeBackend, settle } from '../../../testing/fakes';

describe('Page (dashboard)', () => {
  let fixture: ComponentFixture<Page>;
  let el: HTMLElement;

  beforeEach(async () => {
    localStorage.clear();
    TestBed.configureTestingModule({
      imports: [Page],
      providers: [...provideFakeBackend(), provideRouter([])],
    });
    await settle();
    fixture = TestBed.createComponent(Page);
    el = fixture.nativeElement;
    fixture.detectChanges();
    await fixture.whenStable();
  });

  it('tiene un título principal para lectores de pantalla', () => {
    expect(el.querySelector('h1')!.textContent).toBe('Mi presupuesto');
  });

  it('arma el tablero con balance, categorías, nueva categoría y presets', () => {
    for (const selector of ['app-topbar', 'app-total-balance', 'app-category-card', 'app-create-distribute-cat', 'app-preset-card']) {
      expect(el.querySelector(selector)).not.toBeNull();
    }
  });

  it('los botones de la barra llevan a iniciar sesión y registrarse', () => {
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const page = fixture.componentInstance;

    page.goToLogin();
    page.goToSignUp();

    expect(navigate).toHaveBeenNthCalledWith(1, ['/logIn']);
    expect(navigate).toHaveBeenNthCalledWith(2, ['/signUp']);
  });

  it('cerrar sesión llama a AuthService', async () => {
    await fixture.componentInstance.signOutAction();
    expect(fakeAuth().signOut).toHaveBeenCalled();
  });
});
