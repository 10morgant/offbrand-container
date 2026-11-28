// WaffleMenu.tsx: header app switcher linking to the other package-manager instances.
// Highlights the current tool from theme.other.packageManager (set in createCacheTheme).
import { ActionIcon, Box, Popover, SimpleGrid, Text, UnstyledButton, useMantineTheme } from '@mantine/core';
import { IconGridDots } from '@tabler/icons-react';
import {type PackageManager, palettes} from "#/routes/__root.tsx";

// One entry per deployed instance. Edit urls to match your environment.
const instances: { pm: PackageManager; label: string; mark: string; url: string }[] = [
    { pm: 'npm', label: 'npm', mark: 'npm', url: 'https://npm.cache.corp.internal' },
    { pm: 'docker', label: 'Docker', mark: 'dkr', url: 'https://registry.cache.corp.internal' },
    { pm: 'golang', label: 'Go', mark: 'go', url: 'https://goproxy.cache.corp.internal' },
    { pm: 'python', label: 'Python', mark: 'py', url: 'https://pypi.cache.corp.internal' },
];

export function WaffleMenu() {
    const current = useMantineTheme().other.packageManager as PackageManager;

    return (
        <Popover position="bottom-start" offset={8} shadow="lg" radius="lg" width={280}>
            <Popover.Target>
                <ActionIcon variant="transparent" c="white" size="lg" aria-label="Switch package manager">
                    <IconGridDots size={24} stroke={2.5} />
                </ActionIcon>
            </Popover.Target>
            <Popover.Dropdown p="xs">
                <SimpleGrid cols={3} spacing={4}>
                    {instances.map(({ pm, label, mark, url }) => (
                        <UnstyledButton
                            key={pm}
                            component="a"
                            href={url}
                            aria-current={pm === current ? 'page' : undefined}
                            p="xs"
                            style={{
                                borderRadius: 'var(--mantine-radius-md)',
                                textAlign: 'center',
                                background: pm === current ? 'var(--mantine-color-default-hover)' : undefined,
                            }}
                        >
                            <Box mx="auto" mb={4} w={32} h={32} bg={palettes[pm][6]} c="white" ff="monospace" fw={600} fz="xs"
                                 style={{ borderRadius: 'var(--mantine-radius-md)', display: 'grid', placeItems: 'center' }}>
                                {mark}
                            </Box>
                            <Text size="xs">{label}</Text>
                        </UnstyledButton>
                    ))}
                </SimpleGrid>
            </Popover.Dropdown>
        </Popover>
    );
}