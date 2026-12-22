<?php

namespace Tests\Feature\Channels;

use App\Support\ChannelTypes\ChannelType;
use App\Support\ChannelTypes\ChannelTypeRegistry;
use Tests\TestCase;

class ChannelTypeSnapshotTest extends TestCase
{
    private const SNAPSHOT = 'resources/js/services/channelTypes.backend.json';

    private const REGENERATE = 'docker compose exec -e UPDATE_SNAPSHOTS=1 app php artisan test --filter=ChannelTypeSnapshotTest';

    public function test_the_committed_snapshot_matches_the_backend_registry(): void
    {
        // The registry is static, so other tests' throwaway types survive into this one.
        ChannelTypeRegistry::flush();
        $this->refreshApplication();

        $types = array_map(fn (ChannelType $type) => [
            'label'        => $type->label(),
            'order'        => $type->order(),
            'category'     => $type->category(),
            'description'  => $type->description(),
            'capabilities' => $type->capabilities(),
        ], ChannelTypeRegistry::all());
        ksort($types);

        $expected = json_encode($types, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR)."\n";
        $path = base_path(self::SNAPSHOT);

        if (getenv('UPDATE_SNAPSHOTS')) {
            file_put_contents($path, $expected);
        }

        $this->assertSame(
            $expected,
            is_file($path) ? file_get_contents($path) : '',
            self::SNAPSHOT.' is stale. Regenerate it with: '.self::REGENERATE,
        );
    }
}
