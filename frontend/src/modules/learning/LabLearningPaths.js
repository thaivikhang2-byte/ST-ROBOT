import { getAnalogPath } from './paths/AnalogPaths.js?v=lab-paths-v1';
import { getArduinoPath } from './paths/ArduinoPaths.js?v=lab-paths-v1';
import { getDigitalPath } from './paths/DigitalPaths.js?v=lab-paths-v1';
import { getLocalPath } from './paths/LocalPaths.js?v=lab-paths-v1';

const OFFERED = {
    arduino: ['circuit', 'avr', 'wokwi', 'phet', 'local'],
    microbit: ['python', 'local'],
    'vex-iq': ['gears', 'local'], 'lego-spike': ['gears', 'local'], 'vex-vr': ['gears', 'local'],
};
const cache = new Map();
const freeze = value => {
    if (value && typeof value === 'object' && !Object.isFrozen(value)) {
        Object.values(value).forEach(freeze); Object.freeze(value);
    }
    return value;
};

/** Five practical projects, mapped to existing lesson/file scopes. */
export function getLabLearningPath(courseId, platformKey) {
    if (!OFFERED[courseId]?.includes(platformKey)) return null;
    const key = `${courseId}:${platformKey}`;
    if (!cache.has(key)) {
        const path = platformKey === 'local' ? getLocalPath(courseId)
            : ['circuit', 'phet'].includes(platformKey) ? getAnalogPath(platformKey)
                : ['wokwi', 'avr'].includes(platformKey) ? getArduinoPath(platformKey)
                    : getDigitalPath(platformKey, courseId);
        cache.set(key, path ? freeze(structuredClone(path)) : null);
    }
    return cache.get(key);
}

export function getLabProject(courseId, lessonId, platformKey) {
    return getLabLearningPath(courseId, platformKey)?.projects.find(project => project.lessonId === lessonId) || null;
}
