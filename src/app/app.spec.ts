import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { App } from './app';
import { routes } from './app.routes';
import { provideFakeBackend } from '../testing/fakes';

describe('App', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [App],
      providers: [...provideFakeBackend(), provideRouter([])],
    });
  });

  it('se crea y deja el contenido al router', async () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    await fixture.whenStable();

    expect(fixture.componentInstance).toBeTruthy();
    expect((fixture.nativeElement as HTMLElement).querySelector('router-outlet')).not.toBeNull();
  });

  it('define las rutas del tablero, ingreso y registro', () => {
    expect(routes.map(route => route.path)).toEqual(['', 'logIn', 'signUp']);
  });
});
