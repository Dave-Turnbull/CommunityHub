import { describe, expect, it } from 'vitest'
import backend from '@/services/channelTypes.backend.json'
import { REGISTRY } from '@/services/channelTypes'

const ATTRIBUTES = ['label', 'order', 'category', 'description', 'capabilities'] as const

type Comparable = Record<(typeof ATTRIBUTES)[number], unknown>

function comparable(value: unknown): string {
    return JSON.stringify(Array.isArray(value) ? [...value].sort() : value)
}

function drift(backendTypes: Record<string, Comparable>, frontendTypes: Record<string, Comparable>): string[] {
    const keys = Array.from(new Set([...Object.keys(backendTypes), ...Object.keys(frontendTypes)])).sort()

    return keys.flatMap((key) => {
        const back = backendTypes[key]
        const front = frontendTypes[key]
        if (!front) return [`${key}: registered on the backend, missing from the frontend REGISTRY`]
        if (!back) return [`${key}: in the frontend REGISTRY, missing from the backend registry`]

        return ATTRIBUTES.filter((attribute) => comparable(back[attribute]) !== comparable(front[attribute])).map(
            (attribute) =>
                `${key}.${attribute} differs: backend ${comparable(back[attribute])}, frontend ${comparable(front[attribute])}`,
        )
    })
}

describe('channel type registry parity', () => {
    it('matches the backend ChannelTypeRegistry snapshot', () => {
        expect(drift(backend, REGISTRY)).toEqual([])
    })
})
