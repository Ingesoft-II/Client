import type { HttpClient } from './http'
import type {
  CatalogItem,
  EquipRequest,
  InventoryItem,
  ItemType,
  PaginatedResponse,
  PurchaseRequest,
  PurchaseResponse
} from './types'

const API = '/api/v1'

export interface PurchaseResult {
  response: PurchaseResponse
  idempotencyKey: string
}

export function createShopApi(http: HttpClient) {
  return {
    async getCatalog(page = 0, size = 20, type?: ItemType): Promise<PaginatedResponse<CatalogItem>> {
      const params = new URLSearchParams({ page: String(page), size: String(size) })
      if (type) params.set('type', type)
      return http.request<PaginatedResponse<CatalogItem>>(`${API}/shop/catalog?${params.toString()}`)
    },

    async getInventory(): Promise<InventoryItem[]> {
      return http.request<InventoryItem[]>(`${API}/shop/inventory`)
    },

    async purchase(request: PurchaseRequest, idempotencyKey: string): Promise<PurchaseResponse> {
      return http.request<PurchaseResponse>(`${API}/shop/purchases`, {
        method: 'POST',
        body: request,
        headers: { 'Idempotency-Key': idempotencyKey }
      })
    },

    async getPurchases(page = 0, size = 20): Promise<PaginatedResponse<PurchaseResponse>> {
      const params = new URLSearchParams({ page: String(page), size: String(size) })
      return http.request<PaginatedResponse<PurchaseResponse>>(
        `${API}/shop/purchases?${params.toString()}`
      )
    },

    async equip(request: EquipRequest): Promise<void> {
      return http.request<void>(`${API}/shop/inventory/equipped`, {
        method: 'PUT',
        body: request
      })
    }
  }
}

export type ShopApi = ReturnType<typeof createShopApi>