import { useState } from 'react'
import { Head, Link, router, useForm } from '@inertiajs/react'
import { X } from 'lucide-react'
import { Avatar } from '@/components/ui/Avatar'
import { AvatarUploadControl } from '@/components/ui/AvatarUploadControl'
import { Tabs } from '@/components/ui/Tabs'
import type { TabItem } from '@/components/ui/Tabs'
import { NotificationPreferences } from '@/components/settings/NotificationPreferences'
import { AudioSettings } from '@/components/settings/AudioSettings'
import { AppearanceSettings } from '@/components/settings/AppearanceSettings'
import { GlobalRolesSettings } from '@/components/settings/GlobalRolesSettings'
import { RegistrationSettings } from '@/components/settings/RegistrationSettings'
import { PasswordSettings } from '@/components/settings/PasswordSettings'
import { deleteAvatar } from '@/services/api'
import { describeApiError } from '@/services/errorMessages'
import type { SharedProps, User } from '@/types'

interface Props extends SharedProps {
    user: User
    // Gate::allows('create', [Role::class, null]) — only server admins/staff
    // (anyone holding ManageRoles globally) see the Roles tab at all. See
    // docs/roles-and-permissions.md.
    can_manage_global_roles: boolean
    // Gate::allows('manage', InstanceSetting::class) — gates the Server tab
    // (signup-path toggles). See InstanceSettingPolicy.
    can_manage_instance_settings: boolean
    has_password: boolean
}

export default function SettingsIndex({ user, can_manage_global_roles, can_manage_instance_settings, has_password }: Props) {
    const { data, setData, patch, processing, isDirty } = useForm({
        display_name: user.display_name,
        bio:          user.bio ?? '',
    })

    const [avatarUrl, setAvatarUrl] = useState(user.avatar_url ?? null)
    const [removingAvatar, setRemovingAvatar] = useState(false)
    const [avatarError, setAvatarError] = useState<string | null>(null)

    const removeAvatar = async () => {
        setRemovingAvatar(true)
        setAvatarError(null)
        try {
            await deleteAvatar('user', user.id)
            setAvatarUrl(null)
            router.reload()
        } catch (e) {
            setAvatarError(describeApiError(e, 'Removing the avatar'))
        } finally {
            setRemovingAvatar(false)
        }
    }

    return (
        <>
            <Head title="Settings" />

            <div className="h-screen bg-primary overflow-y-auto">
                <div className="max-w-2xl mx-auto px-4 py-6 sm:px-6 sm:py-12">
                    <div className="flex items-center justify-between mb-8">
                        <h1 className="text-2xl font-bold text-text-primary">Settings</h1>
                        <Link
                            href="/"
                            className="flex items-center gap-1.5 text-sm text-text-muted hover:text-text-primary"
                        >
                            <X className="w-3.5 h-3.5" />
                            Close
                        </Link>
                    </div>

                    <Tabs
                        tabs={[
                            {
                                value: 'profile',
                                label: 'Profile',
                                content: (
                                    <>
                                        {/* Live preview */}
                                        <div className="bg-second rounded-lg p-6 mb-6 flex items-center gap-4">
                                            <Avatar
                                                user={{ ...user, ...data, avatar_url: avatarUrl } as User}
                                                size="lg"
                                                showStatus
                                            />
                                            <div className="min-w-0">
                                                <p className="text-lg font-bold text-text-primary truncate">
                                                    {data.display_name || user.display_name}
                                                </p>
                                                <p className="text-sm text-text-muted">@{user.username}</p>
                                                {data.bio && (
                                                    <p className="text-sm text-text-secondary mt-2">{data.bio}</p>
                                                )}
                                            </div>
                                        </div>

                                        {/* Form */}
                                        <div className="bg-second rounded-lg p-6 space-y-5">
                                            <div>
                                                <label className="block text-xs font-semibold uppercase tracking-wide text-text-secondary mb-1.5">
                                                    Display Name
                                                </label>
                                                <input
                                                    value={data.display_name}
                                                    onChange={(e) => setData('display_name', e.target.value)}
                                                    className="w-full bg-third border border-sixth rounded px-3 py-2 text-sm text-text-primary placeholder:text-text-muted focus:outline-none focus:border-accent-primary transition-colors duration-100"
                                                    maxLength={32}
                                                />
                                            </div>

                                            <div>
                                                <label className="block text-xs font-semibold uppercase tracking-wide text-text-secondary mb-1.5">
                                                    Avatar
                                                </label>
                                                <div className="flex items-center gap-2">
                                                    <AvatarUploadControl
                                                        purpose="user"
                                                        targetId={user.id}
                                                        onUploaded={(url) => {
                                                            setAvatarUrl(url)
                                                            router.reload()
                                                        }}
                                                    />
                                                    {avatarUrl && (
                                                        <button
                                                            type="button"
                                                            onClick={removeAvatar}
                                                            disabled={removingAvatar}
                                                            className="px-3 py-2 rounded bg-fifth hover:bg-sixth text-text-secondary text-sm font-medium transition-colors duration-100 disabled:opacity-50"
                                                        >
                                                            {removingAvatar ? 'Removing…' : 'Remove'}
                                                        </button>
                                                    )}
                                                </div>
                                                {avatarError && <p className="text-xs text-danger mt-1.5">{avatarError}</p>}
                                            </div>

                                            <div>
                                                <label className="block text-xs font-semibold uppercase tracking-wide text-text-secondary mb-1.5">
                                                    About Me
                                                </label>
                                                <textarea
                                                    value={data.bio}
                                                    onChange={(e) => setData('bio', e.target.value)}
                                                    rows={3}
                                                    maxLength={190}
                                                    className="w-full bg-third border border-sixth rounded px-3 py-2 text-sm text-text-primary placeholder:text-text-muted focus:outline-none focus:border-accent-primary transition-colors duration-100 resize-none"
                                                />
                                                <p className="text-[11px] text-text-muted mt-1 text-right">
                                                    {data.bio.length}/190
                                                </p>
                                            </div>

                                            <button
                                                onClick={() => patch('/settings')}
                                                disabled={processing || !isDirty}
                                                className="w-full px-4 py-2 rounded bg-accent-primary hover:bg-accent-secondary text-inverse text-sm font-medium transition-colors duration-100 disabled:opacity-50 disabled:cursor-not-allowed"
                                            >
                                                {processing ? 'Saving…' : 'Save Changes'}
                                            </button>
                                        </div>

                                        <PasswordSettings hasPassword={has_password} />
                                    </>
                                ),
                            },
                            {
                                value: 'notifications',
                                label: 'Notifications',
                                content: <NotificationPreferences />,
                            },
                            {
                                value: 'voice',
                                label: 'Voice & Video',
                                content: <AudioSettings />,
                            },
                            {
                                value: 'appearance',
                                label: 'Appearance',
                                content: <AppearanceSettings />,
                            },
                            ...(can_manage_global_roles
                                ? [{ value: 'roles', label: 'Roles', content: <GlobalRolesSettings /> } as TabItem]
                                : []),
                            ...(can_manage_instance_settings
                                ? [{ value: 'server', label: 'Server', content: <RegistrationSettings /> } as TabItem]
                                : []),
                        ]}
                    />
                </div>
            </div>
        </>
    )
}
