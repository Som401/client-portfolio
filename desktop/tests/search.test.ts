import { describe, expect, it } from 'vitest'
import { searchClients } from '../src/shared/clients'
import { openStore } from './helpers'

describe('search', () => {
  it('ignores accents, double letters and the +216 prefix, and looks in tags', () => {
    const store = openStore()
    store.create({ name: 'Mohamed Kammoun', phone: '98 000 101', address: 'Sakiet Ezzit', tags: ['Massey Ferguson'] })
    store.create({ name: 'Béchir Hammami', phone: '+216 98 000 112', address: 'Route, Sidi Bouzid', tags: ['Pneus'] })
    const names = (query: string, tag: string | null = null) => searchClients(store.clients(), query, tag).map((c) => c.name)
    expect(names('mohammed')).toEqual(['Mohamed Kammoun'])
    expect(names('bechir bouzid')).toEqual(['Béchir Hammami'])
    expect(names('+216 98 000 101')).toEqual(['Mohamed Kammoun'])
    expect(names('98000112')).toEqual(['Béchir Hammami'])
    expect(names('ferguson')).toEqual(['Mohamed Kammoun'])
    expect(names('', 'pneus')).toEqual(['Béchir Hammami'])
    expect(store.clients().map((c) => c.city)).toContain('Sidi Bouzid')
  })
})
