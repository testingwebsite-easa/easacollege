/**
 * Shared helpers for calculating Theory, Lab, and Total syllabus periods
 * and rendering shared experiment/period summaries across Admin and Public views.
 */

export const parsePeriodNumber = (val) => {
    if (val === undefined || val === null) return null;
    const trimmed = String(val).trim();
    if (trimmed === '') return null;
    const parsed = Number(trimmed);
    if (Number.isNaN(parsed)) return null;
    return Math.max(0, parsed);
};

export const isInductionSubject = (subj) => {
    const titleUpper = String(subj?.title || subj?.name || '').toUpperCase();
    const codeUpper = String(subj?.code || '').toUpperCase();
    return titleUpper.includes('INDUCTION') || codeUpper.includes('INDUCTION');
};

export const getSubjectCategoryFlags = (subj = {}) => {
    const categoryUpper = String(subj?.category || '').toUpperCase().trim();
    const typeUpper = String(subj?.categoryType || '').toUpperCase().trim();
    const lVal = Number(subj?.l || 0);
    const pVal = Number(subj?.p || 0);

    const isInduction = isInductionSubject(subj);
    const hasTheoryText = categoryUpper.includes('THEORY');
    const hasPracticalText =
        categoryUpper.includes('PRACTICAL') ||
        categoryUpper.includes('LAB') ||
        categoryUpper === 'PR';
    const isIntegratedText =
        categoryUpper.includes('THEORY CUM') ||
        categoryUpper.includes('INTEGRATED');

    const inferredIntegratedFromLtp =
        lVal > 0 &&
        pVal > 0 &&
        !hasTheoryText &&
        !hasPracticalText &&
        !categoryUpper.includes('EMPLOYABILITY') &&
        !categoryUpper.includes('MANDATORY') &&
        !categoryUpper.includes('NON-FUNCTIONAL') &&
        !categoryUpper.includes('NON FUNCTIONAL') &&
        !categoryUpper.includes('HONOR');

    const isTheoryCumLab =
        !isInduction &&
        (isIntegratedText || (hasTheoryText && hasPracticalText) || inferredIntegratedFromLtp);

    const isPracticalOnly =
        !isInduction &&
        !isTheoryCumLab &&
        (hasPracticalText || (typeUpper === 'PCC' && lVal === 0 && pVal > 0 && !hasTheoryText));

    return {
        isInduction,
        isTheoryCumLab,
        isPracticalOnly,
        hasLabComponent: isTheoryCumLab || isPracticalOnly,
        isTheoryOnly: !isInduction && !isTheoryCumLab && !isPracticalOnly
    };
};

export const computeDefaultUnitPeriods = (subj = {}) => {
    const flags = getSubjectCategoryFlags(subj);
    if (flags.isInduction) return 0;

    const lVal = Number(subj?.l || 0);
    const tVal = Number(subj?.t || 0);
    const pVal = Number(subj?.p || 0);

    // For Theory cum Practical subjects, unit defaults track Theory hours (L + T), not Lab hours (P).
    if (flags.isTheoryCumLab && lVal + tVal > 0) {
        return (lVal + tVal) * 3;
    }

    const contactHrs = lVal + tVal + pVal;
    return contactHrs > 0 ? contactHrs * 3 : 9;
};

export const sumExperimentPeriods = (experiments = []) => {
    const list = Array.isArray(experiments) ? experiments : [];
    let sum = 0;
    let hasAny = false;
    for (const exp of list) {
        const parsed = parsePeriodNumber(exp?.periods);
        if (parsed !== null) {
            hasAny = true;
            sum += parsed;
        }
    }
    return { sum, hasAny };
};

export const computeSubjectPeriodBreakdown = (subj = {}) => {
    const flags = getSubjectCategoryFlags(subj);
    const units = Array.isArray(subj?.units) ? subj.units : [];
    const defaultUnitPeriods = computeDefaultUnitPeriods(subj);

    let calculatedUnitPeriods = 0;
    let hasCustomUnitPeriods = false;
    for (const u of units) {
        const parsed = parsePeriodNumber(u?.periods);
        if (parsed !== null) {
            hasCustomUnitPeriods = true;
            calculatedUnitPeriods += parsed;
        } else {
            calculatedUnitPeriods += defaultUnitPeriods;
        }
    }

    const theoryPeriods =
        units.length > 0
            ? hasCustomUnitPeriods && calculatedUnitPeriods > 0
                ? calculatedUnitPeriods
                : defaultUnitPeriods * units.length
            : 0;

    const explicitLabPeriods = parsePeriodNumber(subj?.labPeriods);
    const { sum: expPeriodsSum, hasAny: hasExperimentPeriods } = sumExperimentPeriods(subj?.experiments);
    const hasExplicitLabPeriods = explicitLabPeriods !== null;
    const hasLabPeriods = hasExplicitLabPeriods || hasExperimentPeriods;
    const labPeriods = hasExplicitLabPeriods ? explicitLabPeriods : hasExperimentPeriods ? expPeriodsSum : 0;

    let totalPeriods = theoryPeriods;
    if (flags.isInduction) {
        totalPeriods = 0;
    } else if (flags.isTheoryCumLab) {
        totalPeriods = theoryPeriods + labPeriods;
    } else if (flags.isPracticalOnly) {
        totalPeriods = hasLabPeriods ? labPeriods : theoryPeriods;
    }

    return {
        ...flags,
        defaultUnitPeriods,
        theoryPeriods,
        labPeriods,
        expPeriodsSum,
        hasExplicitLabPeriods,
        hasExperimentPeriods,
        hasLabPeriods,
        totalPeriods
    };
};

export const buildExperimentsTableHTML = (expList, title = 'List of Exercises', breakdown = null) => {
    if (!Array.isArray(expList) || expList.length === 0) return '';
    const showPeriodsCol = expList.some(exp => parsePeriodNumber(exp?.periods) !== null);
    const nameWidth = showPeriodsCol ? '57%' : '67%';

    return `
        <div style="margin-top: 4px; margin-bottom: 4px;">
            <h4 style="font-size: 9pt; font-weight: bold; font-family: Arial, sans-serif; border-bottom: 1px solid #ddd; padding-bottom: 2px; margin: 0 0 3px 0; text-transform: uppercase;">${title}</h4>
            <table style="width: 100%; border-collapse: collapse; border: 1.5px solid #000; font-size: 9pt; text-align: center;">
                <thead>
                    <tr style="font-weight: bold; font-family: Arial, sans-serif; background-color: #f2f2f2;">
                        <th style="border: 1.5px solid #000; padding: 2.5px; width: 8%;">S.No.</th>
                        <th style="border: 1.5px solid #000; padding: 2.5px; width: ${nameWidth}; text-align: left; padding-left: 6px;">List of Exercises</th>
                        <th style="border: 1.5px solid #000; padding: 2.5px; width: 10%;">CO</th>
                        ${showPeriodsCol ? '<th style="border: 1.5px solid #000; padding: 2.5px; width: 10%;">Periods</th>' : ''}
                        <th style="border: 1.5px solid #000; padding: 2.5px; width: 15%;">RBT Level</th>
                    </tr>
                </thead>
                <tbody>
                    ${expList
                        .map(
                            exp => `
                        <tr>
                            <td style="border: 1.5px solid #000; padding: 2px; text-align: center;">${exp.sNo || ''}</td>
                            <td style="border: 1.5px solid #000; padding: 2px 6px; text-align: left;">${exp.name || ''}</td>
                            <td style="border: 1.5px solid #000; padding: 2px; text-align: center;">${exp.co || ''}</td>
                            ${showPeriodsCol ? `<td style="border: 1.5px solid #000; padding: 2px; text-align: center;">${exp.periods || ''}</td>` : ''}
                            <td style="border: 1.5px solid #000; padding: 2px; text-align: center;">${exp.rbtLevel || 'Apply'}</td>
                        </tr>
                    `
                        )
                        .join('')}
                    ${
                        breakdown?.hasLabPeriods
                            ? `
                        <tr style="font-weight: bold; font-family: Arial, sans-serif; background-color: #fafafa;">
                            <td colspan="${showPeriodsCol ? 3 : 3}" style="border: 1.5px solid #000; padding: 2.5px 6px; text-align: right;">LAB PERIODS</td>
                            ${showPeriodsCol ? `<td style="border: 1.5px solid #000; padding: 2.5px; text-align: center;">${breakdown.labPeriods}</td>` : ''}
                            <td style="border: 1.5px solid #000; padding: 2.5px; text-align: center;">${showPeriodsCol ? 'TOTAL LAB' : `${breakdown.labPeriods} Periods`}</td>
                        </tr>
                    `
                            : ''
                    }
                </tbody>
            </table>
        </div>
    `;
};

export const buildDetailedSyllabusTotalsHTML = (breakdown, hasRenderedUnits) => {
    if (!breakdown || breakdown.isInduction) return '';

    if (breakdown.isTheoryCumLab && (hasRenderedUnits || breakdown.hasLabPeriods)) {
        if (breakdown.hasLabPeriods) {
            return `
                <div style="text-align: right; font-weight: bold; font-family: Arial, sans-serif; font-size: 9pt; margin-top: 4px; margin-bottom: 4px; border-top: 1px solid #ddd; padding-top: 2px;">
                    THEORY: ${breakdown.theoryPeriods} PERIODS &nbsp;|&nbsp; LAB: ${breakdown.labPeriods} PERIODS &nbsp;|&nbsp; TOTAL: ${breakdown.totalPeriods} PERIODS
                </div>
            `;
        }
        return hasRenderedUnits
            ? `
                <div style="text-align: right; font-weight: bold; font-family: Arial, sans-serif; font-size: 9pt; margin-top: 4px; margin-bottom: 4px; border-top: 1px solid #ddd; padding-top: 2px;">
                    TOTAL: ${breakdown.totalPeriods} PERIODS
                </div>
            `
            : '';
    }

    if (breakdown.isPracticalOnly && breakdown.hasLabPeriods) {
        return `
            <div style="text-align: right; font-weight: bold; font-family: Arial, sans-serif; font-size: 9pt; margin-top: 4px; margin-bottom: 4px; border-top: 1px solid #ddd; padding-top: 2px;">
                TOTAL LAB PERIODS: ${breakdown.totalPeriods} PERIODS
            </div>
        `;
    }

    if (hasRenderedUnits) {
        return `
            <div style="text-align: right; font-weight: bold; font-family: Arial, sans-serif; font-size: 9pt; margin-top: 4px; margin-bottom: 4px; border-top: 1px solid #ddd; padding-top: 2px;">
                TOTAL: ${breakdown.totalPeriods} PERIODS
            </div>
        `;
    }

    return '';
};
