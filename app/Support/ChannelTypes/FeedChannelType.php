<?php

namespace App\Support\ChannelTypes;

/**
 * Composes the text and vote Features — no new primitive of its own, same
 * as ForumChannelType. Rendered as a social-media-style feed: full post
 * cards in a single column rather than forum's compact row list. A post has
 * no title/description split — just a message body (like a tweet) with
 * optional attachments, so its composer is a plain MessageInput with no
 * showTitleField. Comments are flat, message-and-reply style
 * (max_comment_depth: 1, the same depth MessageAndCommentChannelType uses),
 * not forum's unlimited nesting. See docs/comments-and-voting.md.
 */
class FeedChannelType implements ChannelType
{
    public function key(): string { return 'feed'; }
    public function label(): string { return 'Feed'; }
    public function icon(): string { return '📰'; }
    public function order(): int { return 4; }
    public function capabilities(): array { return ['text.all', 'vote.all']; }

    public function defaultSettings(): array
    {
        return [
            'comments_enabled'        => true,
            'cascade_delete_comments' => false,
            'max_comment_depth'       => 1,
            'default_sort'            => 'new',
        ];
    }

    public function category(): string { return 'forum'; }
    public function description(): string { return 'A social-media-style feed of short posts with comments and voting.'; }
}
