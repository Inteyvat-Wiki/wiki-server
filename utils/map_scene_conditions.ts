import { isDisplayCondition, joinConditions } from '@inteyvat-wiki/wiki-contracts/condition';
import { isMapScene, type MapDisplayCondition, type MapScene } from '@inteyvat-wiki/wiki-contracts/map';

function record(value: unknown): value is Record<string, unknown> {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/** Read-only upgrade of the previous map condition syntax on disk. Not a second evaluator. */
function previous_expression(value: unknown, depth = 0): MapDisplayCondition | undefined {
    if (depth > 24 || !record(value)) return;
    const { op, ...fields } = value;
    if (op === 'any' || op === 'all') {
        if (Object.keys(fields).length !== 1 || !Array.isArray(fields.args) || !fields.args.length) return;
        const operands: MapDisplayCondition[] = [];
        for (const argument of fields.args) {
            const converted = previous_expression(argument, depth + 1);
            if (!converted) return;
            operands.push(converted);
        }
        return joinConditions(operands, op === 'all' ? 'and' : 'or');
    }
    const operand = { ...fields, type: op };
    if (!Object.hasOwn(fields, 'type') && isDisplayCondition(operand)) return [operand];
}

function adapt_condition(value: unknown): unknown {
    return previous_expression(value) ?? value;
}

function adapt_feature(value: unknown): unknown {
    if (!record(value)) return value;
    return { ...value,
        ...(Object.hasOwn(value, 'condition') ? { condition: adapt_condition(value.condition) } : {}),
        ...(Array.isArray(value.labelVariants) ? { labelVariants: value.labelVariants.map(variant => record(variant)
            ? { ...variant, condition: adapt_condition(variant.condition) } : variant) } : {}),
    };
}

export function read_map_scene_conditions(value: unknown): MapScene | undefined {
    if (isMapScene(value)) return value;
    if (!record(value)) return;
    const converted = { ...value };
    for (const key of ['overlays', 'markers', 'regions', 'layers', 'areas']) {
        const features = value[key];
        if (Array.isArray(features)) converted[key] = features.map(adapt_feature);
    }
    return isMapScene(converted) ? converted : undefined;
}
