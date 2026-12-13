import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useSessionStore } from '@/features/auth/session-store'
import ptBR from '@/i18n/locales/pt-BR.json'
import type { StubReply } from '@/test/api-stub'
import {
  ENTRY,
  ID,
  OTHER,
  PASSWORD,
  callsTo,
  detailHandler,
  renderVault,
} from './vault-test-support'

const { vault } = ptBR
const { generator } = vault

const GENERATE = 'POST /passwords/generate'
const FIRST = 'Gerada-1!aaaaaaaaaaa'
const SECOND = 'Gerada-2!bbbbbbbbbbb'
const PASSED = { score: 100, passed: true }

const reply = (password: string, score = 92) => ({
  body: {
    password,
    score,
    scoreDetail: { length: PASSED, entropy: PASSED, reuse: PASSED, complexity: PASSED },
  },
})

/** Respostas em sequência: cada geração recebe a seguinte. */
function sequence(...replies: StubReply[]) {
  let next = 0
  return (): StubReply => replies[Math.min(next++, replies.length - 1)]!
}

/** Uma resposta que só sai quando o teste mandar. */
function gate() {
  let open: () => void = () => {}
  const opened = new Promise<void>((resolve) => {
    open = resolve
  })
  return { opened, open }
}

const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 30)))

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  Reflect.deleteProperty(navigator, 'clipboard')
})

const passwordField = () => screen.getByLabelText(vault.form.fields.password)
const openButton = () => screen.getByRole('button', { name: generator.open })

async function openGenerator() {
  await userEvent.click(await screen.findByRole('button', { name: generator.open }))
  return await screen.findByRole('dialog')
}

const inside = (dialog: HTMLElement) => within(dialog)
const lengthInput = (dialog: HTMLElement) => inside(dialog).getByLabelText(generator.fields.length)
const minimumInput = (dialog: HTMLElement) =>
  inside(dialog).getByLabelText(generator.fields.minimumScore)
const generateButton = (dialog: HTMLElement) =>
  inside(dialog).getByRole('button', {
    name: new RegExp(`^(${generator.generate}|${generator.generateAgain})$`),
  })
const useButton = (dialog: HTMLElement) =>
  inside(dialog).queryByRole('button', { name: generator.use })
const result = (dialog: HTMLElement) => inside(dialog).queryByLabelText(generator.result)

async function generate(dialog: HTMLElement) {
  await userEvent.click(generateButton(dialog))
  return await inside(dialog).findByLabelText(generator.result)
}

async function retype(input: HTMLElement, value: string) {
  await userEvent.clear(input)
  if (value !== '') {
    await userEvent.type(input, value)
  }
}

describe('parâmetros e geração', () => {
  it('abre com os padrões e só chama a API quando pedem', async () => {
    const { calls } = renderVault({}, '/vault/new')
    const dialog = await openGenerator()

    expect(lengthInput(dialog)).toHaveValue('20')
    expect(minimumInput(dialog)).toHaveValue('')
    expect(inside(dialog).getByLabelText(generator.fields.symbols)).toBeChecked()
    expect(inside(dialog).getByLabelText(generator.fields.excludeAmbiguous)).not.toBeChecked()
    expect(useButton(dialog)).not.toBeInTheDocument()
    expect(callsTo(calls, 'POST', '/passwords/generate')).toHaveLength(0)
  })

  it('envia os padrões (nota mínima em branco vai null) e mostra a senha oculta, com a força e o aviso do reuso', async () => {
    const { calls } = renderVault({ [GENERATE]: reply(FIRST) }, '/vault/new')
    const dialog = await openGenerator()

    const field = await generate(dialog)

    expect(callsTo(calls, 'POST', '/passwords/generate')[0]?.body).toEqual({
      length: 20,
      minimumScore: null,
      includeSymbols: true,
      excludeAmbiguousCharacters: false,
    })
    expect(field).toHaveValue(FIRST)
    expect(field).toHaveAttribute('type', 'password')
    expect(field).toHaveAttribute('readonly')
    expect(field).toHaveAttribute('spellcheck', 'false')
    expect(field).toHaveAttribute('autocomplete', 'off')
    expect(inside(dialog).getByRole('meter')).toHaveAttribute('aria-valuenow', '92')
    expect(inside(dialog).getByText('Critérios atendidos: 4 de 4')).toBeInTheDocument()
    expect(inside(dialog).getByText(generator.reuseNote)).toBeInTheDocument()
    expect(generateButton(dialog)).toHaveTextContent(generator.generateAgain)
  })

  it('envia os parâmetros escolhidos; a nota mínima 0 vai como 0, não como vazio', async () => {
    const { calls } = renderVault({ [GENERATE]: reply(FIRST) }, '/vault/new')
    const dialog = await openGenerator()
    await retype(lengthInput(dialog), ' 32 ')
    await userEvent.type(minimumInput(dialog), '0')
    await userEvent.click(inside(dialog).getByLabelText(generator.fields.symbols))
    await userEvent.click(inside(dialog).getByLabelText(generator.fields.excludeAmbiguous))

    await generate(dialog)

    expect(callsTo(calls, 'POST', '/passwords/generate')[0]?.body).toEqual({
      length: 32,
      minimumScore: 0,
      includeSymbols: false,
      excludeAmbiguousCharacters: true,
    })
  })

  it.each([
    ['1', ''],
    ['128', '100'],
  ])('aceita os limites (tamanho %s, nota mínima "%s")', async (length, minimum) => {
    const { calls } = renderVault({ [GENERATE]: reply(FIRST) }, '/vault/new')
    const dialog = await openGenerator()
    await retype(lengthInput(dialog), length)
    if (minimum) {
      await userEvent.type(minimumInput(dialog), minimum)
    }

    await generate(dialog)

    expect(callsTo(calls, 'POST', '/passwords/generate')).toHaveLength(1)
  })

  it.each(['', '0', '129', '1.5', '-1', '1e2', 'abc'])(
    'recusa o tamanho "%s" no cliente, sem chamar a API',
    async (length) => {
      const { calls } = renderVault({ [GENERATE]: reply(FIRST) }, '/vault/new')
      const dialog = await openGenerator()
      await retype(lengthInput(dialog), length)

      await userEvent.click(generateButton(dialog))

      expect(await inside(dialog).findByText(generator.validation.length)).toBeInTheDocument()
      expect(lengthInput(dialog)).toHaveAttribute('aria-invalid', 'true')
      expect(callsTo(calls, 'POST', '/passwords/generate')).toHaveLength(0)
    },
  )

  it.each(['101', '-1', '2.5', '1e1', 'abc'])(
    'recusa a nota mínima "%s" no cliente, sem chamar a API',
    async (minimum) => {
      const { calls } = renderVault({ [GENERATE]: reply(FIRST) }, '/vault/new')
      const dialog = await openGenerator()
      await userEvent.type(minimumInput(dialog), minimum)

      await userEvent.click(generateButton(dialog))

      expect(await inside(dialog).findByText(generator.validation.minimumScore)).toBeInTheDocument()
      expect(callsTo(calls, 'POST', '/passwords/generate')).toHaveLength(0)
    },
  )

  it('gerar novamente faz outra chamada e mostra o valor novo, oculto mesmo que o anterior estivesse revelado', async () => {
    const { calls } = renderVault(
      { [GENERATE]: sequence(reply(FIRST), reply(SECOND)) },
      '/vault/new',
    )
    const dialog = await openGenerator()
    await generate(dialog)
    await userEvent.click(inside(dialog).getByRole('button', { name: /Mostrar senha gerada/ }))
    expect(result(dialog)).toHaveAttribute('type', 'text')

    await userEvent.click(generateButton(dialog))

    await waitFor(() => expect(result(dialog)).toHaveValue(SECOND))
    expect(result(dialog)).toHaveAttribute('type', 'password')
    expect(callsTo(calls, 'POST', '/passwords/generate')).toHaveLength(2)
  })

  it('dois envios no mesmo instante, antes de a tela atualizar, fazem uma chamada só', async () => {
    const { calls } = renderVault({ [GENERATE]: reply(FIRST) }, '/vault/new')
    const dialog = await openGenerator()
    const button = generateButton(dialog)

    act(() => {
      fireEvent.click(button)
      fireEvent.click(button)
    })
    await inside(dialog).findByLabelText(generator.result)
    await settle()

    expect(callsTo(calls, 'POST', '/passwords/generate')).toHaveLength(1)
  })

  it('depois de um parâmetro inválido dá para gerar (nada fica travado)', async () => {
    const { calls } = renderVault({ [GENERATE]: reply(FIRST) }, '/vault/new')
    const dialog = await openGenerator()
    await retype(lengthInput(dialog), '999')
    await userEvent.click(generateButton(dialog))
    await inside(dialog).findByText(generator.validation.length)

    await retype(lengthInput(dialog), '20')
    await generate(dialog)

    expect(callsTo(calls, 'POST', '/passwords/generate')).toHaveLength(1)
  })

  it('uma geração por vez: o botão fica desabilitado e nem o Enter envia outra', async () => {
    const slow = gate()
    const { calls } = renderVault(
      {
        [GENERATE]: async () => {
          await slow.opened
          return reply(FIRST)
        },
      },
      '/vault/new',
    )
    const dialog = await openGenerator()
    await userEvent.click(generateButton(dialog))

    const busy = await inside(dialog).findByRole('button', { name: generator.generating })
    expect(busy).toBeDisabled()
    await userEvent.click(busy)
    await userEvent.type(lengthInput(dialog), '{Enter}')
    expect(callsTo(calls, 'POST', '/passwords/generate')).toHaveLength(1)

    await act(async () => slow.open())
    expect(await inside(dialog).findByLabelText(generator.result)).toHaveValue(FIRST)
  })
})

describe('falhas', () => {
  it('422 tem mensagem própria e mantém os parâmetros para ajustar', async () => {
    renderVault(
      { [GENERATE]: { status: 422, body: { message: 'texto do servidor' } } },
      '/vault/new',
    )
    const dialog = await openGenerator()
    await retype(lengthInput(dialog), '4')
    await userEvent.type(minimumInput(dialog), '90')

    await userEvent.click(generateButton(dialog))

    expect(await inside(dialog).findByRole('alert')).toHaveTextContent(
      generator.errors.unreachableScore,
    )
    expect(screen.queryByText(/texto do servidor/)).not.toBeInTheDocument()
    expect(lengthInput(dialog)).toHaveValue('4')
    expect(minimumInput(dialog)).toHaveValue('90')
    expect(useButton(dialog)).not.toBeInTheDocument()
  })

  it('400 vira erro nos campos correspondentes, com as mensagens da interface', async () => {
    renderVault(
      {
        [GENERATE]: {
          status: 400,
          body: { errors: { length: ['do servidor'], minimumScore: ['do servidor'] } },
        },
      },
      '/vault/new',
    )
    const dialog = await openGenerator()

    await userEvent.click(generateButton(dialog))

    expect(await inside(dialog).findByText(generator.validation.length)).toBeInTheDocument()
    expect(inside(dialog).getByText(generator.validation.minimumScore)).toBeInTheDocument()
    expect(screen.queryByText(/do servidor/)).not.toBeInTheDocument()
    expect(inside(dialog).queryByRole('alert')).not.toBeInTheDocument()
  })

  it.each([
    ['400 sem campo conhecido', { status: 400, body: { errors: { outro: ['x'] } } }],
    ['500', { status: 500 }],
    ['200 com senha vazia', { body: { password: '', score: 0, scoreDetail: {} } }],
    ['200 sem a senha', { body: {} }],
  ])(
    '%s mostra o erro genérico, mantém os parâmetros e não oferece "usar"',
    async (_name, answer) => {
      renderVault({ [GENERATE]: answer }, '/vault/new')
      const dialog = await openGenerator()
      await retype(lengthInput(dialog), '24')

      await userEvent.click(generateButton(dialog))

      expect(await inside(dialog).findByRole('alert')).toHaveTextContent(generator.errors.generic)
      expect(lengthInput(dialog)).toHaveValue('24')
      expect(useButton(dialog)).not.toBeInTheDocument()
      expect(result(dialog)).not.toBeInTheDocument()
    },
  )

  it('falha de rede mostra o erro genérico', async () => {
    renderVault(
      {
        [GENERATE]: () => {
          throw new TypeError('rede fora')
        },
      },
      '/vault/new',
    )
    const dialog = await openGenerator()

    await userEvent.click(generateButton(dialog))

    expect(await inside(dialog).findByRole('alert')).toHaveTextContent(generator.errors.generic)
  })

  it('se a nova geração falha, a senha anterior não fica na tela', async () => {
    renderVault({ [GENERATE]: sequence(reply(FIRST), { status: 422 }) }, '/vault/new')
    const dialog = await openGenerator()
    await generate(dialog)

    await userEvent.click(generateButton(dialog))

    expect(await inside(dialog).findByRole('alert')).toHaveTextContent(
      generator.errors.unreachableScore,
    )
    expect(result(dialog)).not.toBeInTheDocument()
    expect(useButton(dialog)).not.toBeInTheDocument()
    expect(document.body.innerHTML).not.toContain(FIRST)
  })

  it('pedir outra com um parâmetro inválido também descarta a anterior', async () => {
    renderVault({ [GENERATE]: reply(FIRST) }, '/vault/new')
    const dialog = await openGenerator()
    await generate(dialog)
    await retype(lengthInput(dialog), '999')

    await userEvent.click(generateButton(dialog))

    expect(await inside(dialog).findByText(generator.validation.length)).toBeInTheDocument()
    expect(result(dialog)).not.toBeInTheDocument()
    expect(useButton(dialog)).not.toBeInTheDocument()
  })

  it('um erro some quando a geração seguinte dá certo', async () => {
    renderVault({ [GENERATE]: sequence({ status: 500 }, reply(FIRST)) }, '/vault/new')
    const dialog = await openGenerator()
    await userEvent.click(generateButton(dialog))
    await inside(dialog).findByRole('alert')

    await generate(dialog)

    expect(inside(dialog).queryByRole('alert')).not.toBeInTheDocument()
  })

  it('401 que a sessão não explica avisa que nada foi feito', async () => {
    renderVault(
      { [GENERATE]: { status: 401 }, 'POST /auth/refresh': { status: 503 } },
      '/vault/new',
    )
    const dialog = await openGenerator()

    await userEvent.click(generateButton(dialog))

    expect(await inside(dialog).findByRole('alert')).toHaveTextContent(vault.errors.unauthorized)
  })

  it('401 com a sessão encerrada: só o login, sem o aviso de "nada foi feito"', async () => {
    renderVault(
      { [GENERATE]: { status: 401 }, 'POST /auth/refresh': { status: 401 } },
      '/vault/new',
    )
    const dialog = await openGenerator()

    await userEvent.click(generateButton(dialog))

    expect(await screen.findByRole('heading', { name: ptBR.auth.login.title })).toBeInTheDocument()
    await settle()
    expect(screen.queryByText(vault.errors.unauthorized)).not.toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('chamada recusada por troca de conta: só o aviso da troca, sem o de "nada foi feito"', async () => {
    const { calls } = renderVault({ 'GET /auth/me': { body: OTHER } }, '/vault/new')
    const dialog = await openGenerator()
    act(() => {
      useSessionStore
        .getState()
        .signIn('jwt-da-bia', new Date(Date.now() + 3_600_000).toISOString(), true)
    })

    await userEvent.click(generateButton(dialog))

    expect(await screen.findByText(ptBR.auth.accountChanged)).toBeInTheDocument()
    await settle()
    expect(screen.queryByText(vault.errors.unauthorized)).not.toBeInTheDocument()
    expect(callsTo(calls, 'POST', '/passwords/generate')).toHaveLength(0)
  })
})

describe('usar, cancelar e fechar', () => {
  it('"Usar esta senha" preenche o campo, fecha o modal e a senha vai no salvamento', async () => {
    const { calls } = renderVault(
      {
        [GENERATE]: reply(FIRST),
        'POST /vault/entries': { status: 201, body: ENTRY },
        [`GET /vault/entries/${ID}`]: detailHandler(ENTRY),
      },
      '/vault/new',
    )
    await userEvent.type(await screen.findByLabelText(vault.form.fields.title), 'Banco')
    const dialog = await openGenerator()
    await generate(dialog)

    await userEvent.click(useButton(dialog)!)

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(passwordField()).toHaveValue(FIRST)
    expect(passwordField()).toHaveAttribute('type', 'password')
    expect(callsTo(calls, 'POST', '/vault/entries')).toHaveLength(0) // usar não salva
    await userEvent.click(screen.getByRole('button', { name: vault.form.submitCreate }))
    await waitFor(() => expect(callsTo(calls, 'POST', '/vault/entries')).toHaveLength(1))
    expect(callsTo(calls, 'POST', '/vault/entries')[0]?.body).toMatchObject({ password: FIRST })
  })

  it('usar valida o campo: o erro de senha obrigatória some', async () => {
    renderVault({ [GENERATE]: reply(FIRST) }, '/vault/new')
    await userEvent.click(await screen.findByRole('button', { name: vault.form.submitCreate }))
    expect(await screen.findByText(vault.form.validation.passwordRequired)).toBeInTheDocument()
    const dialog = await openGenerator()
    await generate(dialog)

    await userEvent.click(useButton(dialog)!)

    await waitFor(() =>
      expect(screen.queryByText(vault.form.validation.passwordRequired)).not.toBeInTheDocument(),
    )
  })

  it('usar volta o campo para oculto, mesmo que estivesse revelado', async () => {
    renderVault({ [GENERATE]: reply(FIRST) }, '/vault/new')
    await userEvent.click(await screen.findByRole('button', { name: 'Mostrar senha' }))
    expect(passwordField()).toHaveAttribute('type', 'text')
    const dialog = await openGenerator()
    await generate(dialog)

    await userEvent.click(useButton(dialog)!)

    expect(passwordField()).toHaveValue(FIRST)
    expect(passwordField()).toHaveAttribute('type', 'password')
  })

  it('na edição, usar e salvar envia a senha gerada no PUT', async () => {
    const { calls } = renderVault(
      {
        [GENERATE]: reply(FIRST),
        [`GET /vault/entries/${ID}`]: detailHandler(ENTRY),
        [`PUT /vault/entries/${ID}`]: { body: ENTRY },
      },
      `/vault/${ID}/edit`,
    )
    const dialog = await openGenerator()
    await generate(dialog)
    await userEvent.click(useButton(dialog)!)
    expect(callsTo(calls, 'PUT', `/vault/entries/${ID}`)).toHaveLength(0)

    await userEvent.click(screen.getByRole('button', { name: vault.form.submitUpdate }))

    await waitFor(() => expect(callsTo(calls, 'PUT', `/vault/entries/${ID}`)).toHaveLength(1))
    expect(callsTo(calls, 'PUT', `/vault/entries/${ID}`)[0]?.body).toMatchObject({
      password: FIRST,
    })
  })

  it.each([
    [
      'Cancelar',
      async (dialog: HTMLElement) =>
        userEvent.click(inside(dialog).getByRole('button', { name: generator.cancel })),
    ],
    ['Esc', async () => userEvent.keyboard('{Escape}')],
    [
      'clique fora',
      // O fundo escurecido é o irmão anterior do diálogo.
      async (dialog: HTMLElement) => userEvent.click(dialog.previousElementSibling as Element),
    ],
  ])(
    '%s fecha sem alterar o campo; reabrir não mostra o valor nem os parâmetros anteriores',
    async (_name, close) => {
      renderVault(
        {
          [GENERATE]: reply(FIRST),
          [`GET /vault/entries/${ID}`]: detailHandler(ENTRY),
        },
        `/vault/${ID}/edit`,
      )
      const dialog = await openGenerator()
      await retype(lengthInput(dialog), '33')
      await generate(dialog)

      await close(dialog)

      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
      expect(passwordField()).toHaveValue(PASSWORD)
      expect(document.body.innerHTML).not.toContain(FIRST)
      const again = await openGenerator()
      expect(result(again)).not.toBeInTheDocument()
      expect(useButton(again)).not.toBeInTheDocument()
      expect(lengthInput(again)).toHaveValue('20')
    },
  )

  it('uma resposta que chega depois de o modal fechar é descartada, mesmo com ele reaberto', async () => {
    const slow = gate()
    renderVault(
      {
        [GENERATE]: async () => {
          await slow.opened
          return reply(FIRST)
        },
      },
      '/vault/new',
    )
    const dialog = await openGenerator()
    await userEvent.click(generateButton(dialog))
    await userEvent.keyboard('{Escape}')
    const again = await openGenerator()

    await act(async () => slow.open())
    await settle()

    expect(result(again)).not.toBeInTheDocument()
    expect(useButton(again)).not.toBeInTheDocument()
    expect(passwordField()).toHaveValue('')
    expect(document.body.innerHTML).not.toContain(FIRST)
  })
})

describe('o modal nunca salva a entrada', () => {
  it.each([
    ['criar', '/vault/new'],
    ['editar', `/vault/${ID}/edit`],
  ])(
    'ao %s: Enter nos parâmetros e todos os botões do modal não enviam o formulário',
    async (_name, route) => {
      const { calls } = renderVault(
        {
          [GENERATE]: reply(FIRST),
          [`GET /vault/entries/${ID}`]: detailHandler(ENTRY),
          [`PUT /vault/entries/${ID}`]: { body: ENTRY },
          'POST /vault/entries': { status: 201, body: ENTRY },
        },
        route,
      )
      // O título preenchido e uma senha: se o envio subisse, o formulário seria salvo.
      const title = await screen.findByLabelText(vault.form.fields.title)
      await retype(title, 'Banco')
      await retype(passwordField(), 'ja-digitada')
      let dialog = await openGenerator()

      await userEvent.type(lengthInput(dialog), '{Enter}')
      await inside(dialog).findByLabelText(generator.result)
      await userEvent.type(minimumInput(dialog), '{Enter}')
      await userEvent.click(
        await inside(dialog).findByRole('button', { name: generator.generateAgain }),
      )
      await userEvent.click(await inside(dialog).findByRole('button', { name: generator.use }))
      dialog = await openGenerator()
      await userEvent.click(inside(dialog).getByRole('button', { name: generator.cancel }))
      await settle()

      expect(
        calls.filter((call) => call.path.startsWith('/vault/entries') && call.method !== 'GET'),
      ).toEqual([])
    },
  )

  it('enquanto a entrada está sendo salva, "Gerar senha" fica desabilitado', async () => {
    const slow = gate()
    renderVault(
      {
        'POST /vault/entries': async () => {
          await slow.opened
          return { status: 500 }
        },
      },
      '/vault/new',
    )
    await userEvent.type(await screen.findByLabelText(vault.form.fields.title), 'Banco')
    await userEvent.type(passwordField(), 'segredo')
    expect(openButton()).toBeEnabled()

    await userEvent.click(screen.getByRole('button', { name: vault.form.submitCreate }))

    await waitFor(() => expect(openButton()).toBeDisabled())
    await act(async () => slow.open())
    await waitFor(() => expect(openButton()).toBeEnabled())
  })
})

describe('o segredo gerado não sai da memória do modal', () => {
  /** Clipboard simulado com o conteúdo à vista, e a página com foco. */
  function installClipboard() {
    const mock = { content: '', writeText: vi.fn(), readText: vi.fn() }
    mock.writeText.mockImplementation(async (text: string) => {
      mock.content = text
    })
    mock.readText.mockImplementation(async () => mock.content)
    Object.defineProperty(navigator, 'clipboard', { value: mock, configurable: true })
    vi.spyOn(document, 'hasFocus').mockReturnValue(true)
    return mock
  }

  it('gerar, revelar, copiar e fechar não deixam a senha em storage, URL, título, console nem cache', async () => {
    const consoleSpies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((method) =>
      vi.spyOn(console, method).mockImplementation(() => undefined),
    )
    const clipboard = installClipboard()
    const { client, router } = renderVault({ [GENERATE]: reply(FIRST) }, '/vault/new')
    const cached = () =>
      JSON.stringify([
        client
          .getQueryCache()
          .getAll()
          .map((query) => query.state),
        client
          .getMutationCache()
          .getAll()
          .map((mutation) => mutation.state),
      ])
    const assertNowhere = () => {
      expect(JSON.stringify({ ...localStorage })).not.toContain(FIRST)
      expect(JSON.stringify({ ...sessionStorage })).not.toContain(FIRST)
      expect(JSON.stringify(router.state.location)).not.toContain(FIRST)
      expect(document.title).not.toContain(FIRST)
      for (const spy of consoleSpies) {
        expect(JSON.stringify(spy.mock.calls)).not.toContain(FIRST)
      }
    }
    const dialog = await openGenerator()
    await generate(dialog)
    await userEvent.click(inside(dialog).getByRole('button', { name: /Mostrar senha gerada/ }))
    await userEvent.click(inside(dialog).getByRole('button', { name: /Copiar senha gerada/ }))
    expect(clipboard.content).toBe(FIRST)
    assertNowhere()

    await userEvent.click(inside(dialog).getByRole('button', { name: generator.cancel }))
    await settle()

    assertNowhere()
    expect(cached()).not.toContain(FIRST)
    expect(document.body.innerHTML).not.toContain(FIRST)
  })

  it.each([
    ['o fim da sessão', () => useSessionStore.getState().signOut()],
    ['a expiração', () => useSessionStore.getState().expire()],
    [
      'a troca de conta',
      () => {
        useSessionStore
          .getState()
          .signIn('jwt-da-bia', new Date(Date.now() + 3_600_000).toISOString())
        useSessionStore.getState().setUser(OTHER)
      },
    ],
  ])('%s com o modal aberto descarta o valor e limpa o clipboard', async (_name, end) => {
    const clipboard = installClipboard()
    renderVault({ [GENERATE]: reply(FIRST) }, '/vault/new')
    const dialog = await openGenerator()
    await generate(dialog)
    await userEvent.click(inside(dialog).getByRole('button', { name: /Copiar senha gerada/ }))
    expect(clipboard.content).toBe(FIRST)

    act(end)

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(document.body.innerHTML).not.toContain(FIRST)
    await waitFor(() => expect(clipboard.content).toBe(''))
  })
})
