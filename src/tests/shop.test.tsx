import { describe, expect, it, beforeEach } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { Shop } from '../pages/Shop'
import { Inventory } from '../pages/Inventory'
import { PurchaseDialog, mapPurchaseError, generateIdempotencyKey } from '../components/PurchaseDialog'
import { ApiError, createHttp } from '../api/http'
import { createShopApi } from '../api/shop'
import { resetMockState, setMockInventoryEmpty } from '../mocks/handlers'
import type { CatalogItem } from '../api/types'

const BASE = 'http://localhost:8080'

const skinItem: CatalogItem = {
  itemId: 'skin-neon-01',
  name: 'Skin Neón',
  type: 'SKIN',
  rarity: 'RARE',
  priceCents: 499,
  currency: 'USD',
  unlockLevel: null,
  previewUrl: null,
  owned: false
}

const lockedItem: CatalogItem = {
  ...skinItem,
  itemId: 'skin-oro-02',
  name: 'Skin Oro',
  rarity: 'LEGENDARY',
  priceCents: 1200,
  unlockLevel: 7
}

function createApis() {
  const http = createHttp({
    baseUrl: BASE,
    getRefreshToken: () => 'mock-refresh-token',
    onSessionExpired: () => {}
  })
  http.tokens.setAccessToken('mock-access-token')
  return { shopApi: createShopApi(http) }
}

function renderPage(ui: React.ReactElement) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } }
  })
  const result = render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>{ui}</MemoryRouter>
    </QueryClientProvider>
  )
  return { ...result, queryClient }
}

describe('Tienda · mapeo de errores de compra (H8.7 · RF_05)', () => {
  it('mapea 402 a «Compra rechazada»', () => {
    const err = new ApiError({
      status: 402,
      title: 'Pago rechazado',
      type: 'https://killerprotocol.dev/problems/pago-rechazado',
      detail: 'La pasarela rechazó el pago.'
    })
    expect(mapPurchaseError(err, skinItem)).toBe('Compra rechazada.')
  })

  it('mapea 409 a «Ya posees este artículo»', () => {
    const err = new ApiError({
      status: 409,
      title: 'Conflicto',
      type: 'https://killerprotocol.dev/problems/articulo-ya-poseido',
      detail: 'Ya posees este artículo.'
    })
    expect(mapPurchaseError(err, skinItem)).toBe('Ya posees este artículo.')
  })

  it('mapea 422 a «se desbloquea en el nivel N»', () => {
    const err = new ApiError({
      status: 422,
      title: 'Regla de negocio',
      type: 'https://killerprotocol.dev/problems/item-bloqueado-por-nivel',
      detail: 'El ítem se desbloquea en el nivel 7.'
    })
    expect(mapPurchaseError(err, lockedItem)).toBe(
      'Este artículo se desbloquea al alcanzar el nivel 7.'
    )
  })

  it('mapea 503 a «pasarela no disponible»', () => {
    const err = new ApiError({
      status: 503,
      title: 'Servicio no disponible',
      type: 'https://killerprotocol.dev/problems/pasarela-no-disponible',
      detail: 'La pasarela de pagos no respondió. Intenta de nuevo.'
    })
    expect(mapPurchaseError(err, skinItem)).toBe('Pasarela no disponible, intenta de nuevo.')
  })

  it('genera claves de idempotencia distintas', () => {
    expect(generateIdempotencyKey()).not.toBe(generateIdempotencyKey())
    expect(generateIdempotencyKey()).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
    )
  })
})

describe('PurchaseDialog · Idempotency-Key (H8.7)', () => {
  beforeEach(() => {
    resetMockState()
  })

  it('reutiliza la misma Idempotency-Key en todos los reintentos', async () => {
    const user = userEvent.setup()
    const keys: string[] = []
    const tokens: string[] = []

    render(
      <PurchaseDialog
        item={skinItem}
        onPurchase={async (_itemId, token, key) => {
          keys.push(key)
          tokens.push(token)
          if (keys.length < 3) {
            throw new ApiError({
              status: 503,
              title: 'Servicio no disponible',
              type: 'https://killerprotocol.dev/problems/pasarela-no-disponible',
              detail: 'La pasarela no respondió.'
            })
          }
        }}
        onClose={() => {}}
      />
    )

    const buyButton = screen.getByRole('button', { name: /comprar/i })
    await user.click(buyButton)
    await waitFor(() => expect(screen.getByRole('alert')).toBeInTheDocument())
    await user.click(buyButton)
    await waitFor(() => expect(keys).toHaveLength(2))
    await user.click(buyButton)
    await waitFor(() => expect(keys).toHaveLength(3))

    expect(keys).toHaveLength(3)
    expect(new Set(keys).size).toBe(1)
    expect(tokens).toEqual(['tok_ok', 'tok_ok', 'tok_ok'])
  })

  it('muestra el error mapeado y permite reintentar', async () => {
    const user = userEvent.setup()
    let calls = 0

    render(
      <PurchaseDialog
        item={skinItem}
        onPurchase={async () => {
          calls++
          throw new ApiError({
            status: 402,
            title: 'Pago rechazado',
            type: 'https://killerprotocol.dev/problems/pago-rechazado',
            detail: 'La pasarela rechazó el pago.'
          })
        }}
        onClose={() => {}}
      />
    )

    await user.click(screen.getByRole('button', { name: /comprar/i }))

    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Compra rechazada.'))
    expect(calls).toBe(1)

    await user.click(screen.getByRole('button', { name: /comprar/i }))
    await waitFor(() => expect(calls).toBe(2))
  })

  it('ofrece los tokens de pago de prueba en modo desarrollo', async () => {
    render(<PurchaseDialog item={skinItem} onPurchase={async () => {}} onClose={() => {}} />)
    const tokenSelect = screen.getByLabelText(/token de pago/i)
    const options = within(tokenSelect).getAllByRole('option').map((o) => o.textContent)
    expect(options).toEqual(['tok_ok', 'tok_declined', 'tok_timeout'])
  })
})

describe('Tienda · catálogo y compra (H8.7 · RF_05)', () => {
  beforeEach(() => {
    resetMockState()
  })

  it('lista el catálogo con filtro por tipo, insignia «Poseído» e ítems por nivel', async () => {
    const { shopApi } = createApis()
    renderPage(<Shop shopApi={shopApi} />)

    expect(await screen.findByText('Skin Neón')).toBeInTheDocument()
    expect(screen.getByText('Skin Oro')).toBeInTheDocument()
    expect(screen.getByText('Se desbloquea en el nivel 7')).toBeInTheDocument()
    expect(screen.getByText('Pase de Batalla S1')).toBeInTheDocument()

    const OroCard = screen.getByText('Skin Oro').closest('.catalog-item') as HTMLElement
    expect(within(OroCard).queryByRole('button', { name: /comprar/i })).not.toBeInTheDocument()

    const user = userEvent.setup()
    await user.selectOptions(screen.getByLabelText(/filtrar por tipo/i), 'SKIN')
    await waitFor(() => expect(screen.queryByText('Pase de Batalla S1')).not.toBeInTheDocument())
    expect(screen.queryByText('Emote Saludo')).not.toBeInTheDocument()
  })

  it('compra con éxito: 201, toast de confirmación e insignia «Poseído»', async () => {
    const user = userEvent.setup()
    const { shopApi } = createApis()
    renderPage(<Shop shopApi={shopApi} />)

    const card = (await screen.findByText('Skin Neón')).closest('.catalog-item') as HTMLElement
    await user.click(within(card).getByRole('button', { name: /comprar/i }))

    const dialog = screen.getByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: /comprar/i }))

    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('¡Compra realizada!'))
    await waitFor(() => expect(screen.getByText('Poseído')).toBeInTheDocument())
  })

  it('repite la compra con la misma Idempotency-Key y el mock devuelve el mismo purchaseId', async () => {
    const { shopApi } = createApis()

    const first = await shopApi.purchase(
      { itemId: 'skin-neon-01', paymentMethodToken: 'tok_ok' },
      'key-1'
    )
    const second = await shopApi.purchase(
      { itemId: 'skin-neon-01', paymentMethodToken: 'tok_ok' },
      'key-1'
    )

    expect(first.purchaseId).toBe(second.purchaseId)
    expect(first.itemId).toBe(second.itemId)
  })
})

describe('Inventario · equipar (H8.7 · RF_05)', () => {
  beforeEach(() => {
    resetMockState()
  })

  it('lista el inventario y permite equipar un artículo', async () => {
    const user = userEvent.setup()
    const { shopApi } = createApis()
    const { queryClient } = renderPage(<Inventory shopApi={shopApi} />)

    expect(await screen.findByText('Skin Recruta')).toBeInTheDocument()
    expect(screen.getByText('Equipado')).toBeInTheDocument()

    await shopApi.purchase({ itemId: 'emote-salute', paymentMethodToken: 'tok_ok' }, 'key-equip')
    await queryClient.invalidateQueries()
    await waitFor(() => expect(screen.getByText('Emote Saludo')).toBeInTheDocument())

    const emoteRow = screen.getByText('Emote Saludo').closest('tr') as HTMLElement
    await user.click(within(emoteRow).getByRole('button', { name: /equipar/i }))

    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Artículo equipado.'))
    await waitFor(() => expect(within(emoteRow).getByText('Equipado')).toBeInTheDocument())
  })

  it('muestra estado vacío cuando el inventario está vacío', async () => {
    setMockInventoryEmpty()
    const { shopApi } = createApis()
    renderPage(<Inventory shopApi={shopApi} />)
    await waitFor(() => expect(screen.getByText('Tu inventario está vacío.')).toBeInTheDocument())
  })
})