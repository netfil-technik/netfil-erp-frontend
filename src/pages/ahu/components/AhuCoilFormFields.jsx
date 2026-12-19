import React from 'react';
import { FormField, Input } from '../../../components/ui/FormField';

/**
 * Reusable 10-field technical specification grid for an AHU Coil.
 * "Type" is automatically derived from the selected coil and kept non-editable.
 */
const AhuCoilFormFields = ({
  values = {},
  onChange,
  disabled = false,
  readOnly = false,
  idPrefix = 'ahu-coil',
}) => {
  const handleInputChange = (field) => (e) => {
    if (disabled || readOnly || !onChange) return;
    onChange(field, e.target.value);
  };

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
      <FormField label="Make">
        <Input
          id={`${idPrefix}-make`}
          name="make"
          value={values.make ?? ''}
          onChange={handleInputChange('make')}
          placeholder="NETFIL TECHNIK PVT. LTD."
          disabled={disabled || readOnly}
        />
      </FormField>

      <FormField
        label="Type"
        helperText="Automatically derived from the selected coil type."
      >
        <Input
          id={`${idPrefix}-type`}
          name="type"
          value={values.type ?? ''}
          readOnly
          disabled
          className="bg-slate-100 text-slate-700 font-semibold cursor-not-allowed"
        />
      </FormField>

      <FormField label="Coil Size (INCH)">
        <Input
          id={`${idPrefix}-coilSizeInch`}
          name="coilSizeInch"
          value={values.coilSizeInch ?? ''}
          onChange={handleInputChange('coilSizeInch')}
          placeholder="Enter coil size in inch"
          disabled={disabled || readOnly}
        />
      </FormField>

      <FormField label="Coil Size (MM)">
        <Input
          id={`${idPrefix}-coilSizeMm`}
          name="coilSizeMm"
          value={values.coilSizeMm ?? ''}
          onChange={handleInputChange('coilSizeMm')}
          placeholder="Enter coil size in mm"
          disabled={disabled || readOnly}
        />
      </FormField>

      <FormField label="No. of Fin">
        <Input
          id={`${idPrefix}-noOfFin`}
          name="noOfFin"
          value={values.noOfFin ?? ''}
          onChange={handleInputChange('noOfFin')}
          placeholder="Enter no. of fins"
          disabled={disabled || readOnly}
        />
      </FormField>

      <FormField label="Tube Expansion">
        <Input
          id={`${idPrefix}-tubeExpansion`}
          name="tubeExpansion"
          value={values.tubeExpansion ?? ''}
          onChange={handleInputChange('tubeExpansion')}
          placeholder="HYDRAULIC BULLET EXPAND"
          disabled={disabled || readOnly}
        />
      </FormField>

      <FormField label="Tube Material">
        <Input
          id={`${idPrefix}-tubeMaterial`}
          name="tubeMaterial"
          value={values.tubeMaterial ?? ''}
          onChange={handleInputChange('tubeMaterial')}
          placeholder="COPPER"
          disabled={disabled || readOnly}
        />
      </FormField>

      <FormField label="Fin Material">
        <Input
          id={`${idPrefix}-finMaterial`}
          name="finMaterial"
          value={values.finMaterial ?? ''}
          onChange={handleInputChange('finMaterial')}
          placeholder="ALUMINIUM"
          disabled={disabled || readOnly}
        />
      </FormField>

      <FormField label="Tube Dia">
        <Input
          id={`${idPrefix}-tubeDia`}
          name="tubeDia"
          value={values.tubeDia ?? ''}
          onChange={handleInputChange('tubeDia')}
          placeholder={'\u00BD" OD'}
          disabled={disabled || readOnly}
        />
      </FormField>

      <FormField label="Coil Testing">
        <Input
          id={`${idPrefix}-coilTesting`}
          name="coilTesting"
          value={values.coilTesting ?? ''}
          onChange={handleInputChange('coilTesting')}
          placeholder="145 PSI HYDRAULIC PRESSURE"
          disabled={disabled || readOnly}
        />
      </FormField>
    </div>
  );
};

export default AhuCoilFormFields;
