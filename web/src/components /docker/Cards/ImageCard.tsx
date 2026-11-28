import {Card, Stack, Text} from "@mantine/core";
import {Link} from "@tanstack/react-router";
import type {Image} from "#/logic/types.ts";

export function ImageCard({image}: { image?: Image }) {
    if (!image) {
        return (
            <Card p="sm" radius="md" withBorder style={{height: "100%"}}>
                <Stack align={"center"} justify={"center"} style={{height: "100%"}}>
                    <Text c={"dimmed"}>No image</Text>
                </Stack>
            </Card>
        )
    }

    return (
        <Link
            to="/$namespace/$image"
            params={{namespace: image.namespace_name, image: image.name}}
            style={{display: "block", height: "100%", color: "inherit", textDecoration: "none"}}
        >
            <Card p="sm" radius="md" withBorder style={{height: "100%"}}>
                <Text ff="monospace" fw={600}>
                    {image.namespace_name}/{image.name}
                </Text>
                <Text size="sm" c="dimmed" mb="xs">
                    {image.tags_count} tags
                </Text>
            </Card>
        </Link>
    )
}