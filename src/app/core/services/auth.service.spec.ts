import { TestBed } from '@angular/core/testing';
import { AuthService } from './auth.service';
import { SupabaseService } from './supabase.service';
import { fakeUser } from '../../../testing/fakes';

type AuthCallback = (event: string, session: { user: unknown } | null) => void;

/** Cliente de auth de Supabase falso: la sesión y los eventos se controlan desde el test. */
function fakeAuthClient(sessionUser: unknown = null) {
  let listener: AuthCallback = () => {};
  const auth = {
    getSession: vi.fn(async () => ({ data: { session: sessionUser ? { user: sessionUser } : null } })),
    onAuthStateChange: vi.fn((callback: AuthCallback) => {
      listener = callback;
      return { data: { subscription: { unsubscribe: () => {} } } };
    }),
    signInWithPassword: vi.fn(async () => ({ data: { user: fakeUser() }, error: null as Error | null })),
    signUp: vi.fn(async () => ({ data: { user: fakeUser() }, error: null as Error | null })),
    signOut: vi.fn(async () => ({ error: null as Error | null })),
  };
  return { auth, emit: (event: string, user: unknown) => listener(event, user ? { user } : null) };
}

async function setup(sessionUser: unknown = null) {
  const fake = fakeAuthClient(sessionUser);
  TestBed.configureTestingModule({
    providers: [{ provide: SupabaseService, useValue: { client: { auth: fake.auth } } }],
  });
  const service = TestBed.inject(AuthService);
  await Promise.resolve();
  await new Promise(resolve => setTimeout(resolve, 0));
  return { service, ...fake };
}

describe('AuthService', () => {
  it('queda listo y sin usuario cuando no hay sesión', async () => {
    const { service } = await setup();

    expect(service.ready()).toBe(true);
    expect(service.currentUser()).toBeNull();
    expect(service.userIsLoggedIn()).toBe(false);
  });

  it('recupera la sesión guardada al iniciar', async () => {
    const { service } = await setup(fakeUser());

    expect(service.ready()).toBe(true);
    expect(service.currentUser()?.id).toBe(fakeUser().id);
    expect(service.userIsLoggedIn()).toBe(true);
  });

  it('no cambia la señal si el refresco del token trae el mismo usuario', async () => {
    const { service, emit } = await setup(fakeUser());
    const before = service.currentUser();

    emit('TOKEN_REFRESHED', fakeUser());

    expect(service.currentUser()).toBe(before);
  });

  it('cierra la sesión si otra pestaña la cerró', async () => {
    const { service, emit } = await setup(fakeUser());

    emit('SIGNED_OUT', null);

    expect(service.currentUser()).toBeNull();
  });

  it('signIn guarda el usuario', async () => {
    const { service, auth } = await setup();

    await service.signIn('qa@example.test', 'secreto');

    expect(auth.signInWithPassword).toHaveBeenCalledWith({ email: 'qa@example.test', password: 'secreto' });
    expect(service.userIsLoggedIn()).toBe(true);
  });

  it('signIn lanza el error de Supabase y no inicia sesión', async () => {
    const { service, auth } = await setup();
    auth.signInWithPassword.mockResolvedValueOnce({ data: { user: null as never }, error: new Error('Invalid login') });

    await expect(service.signIn('qa@example.test', 'mal')).rejects.toThrow('Invalid login');
    expect(service.userIsLoggedIn()).toBe(false);
  });

  it('signUp envía el nombre en los metadatos', async () => {
    const { service, auth } = await setup();

    await service.signUp('QA', 'qa@example.test', 'secreto');

    expect(auth.signUp).toHaveBeenCalledWith({
      email: 'qa@example.test',
      password: 'secreto',
      options: { data: { name: 'QA' } },
    });
  });

  it('signOut limpia el usuario', async () => {
    const { service } = await setup(fakeUser());

    await service.signOut();

    expect(service.currentUser()).toBeNull();
  });
});
