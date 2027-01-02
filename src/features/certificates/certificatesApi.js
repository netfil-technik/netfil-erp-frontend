import { apiSlice } from '../api/apiSlice';

/**
 * Centralized Certificates RTK Query API Slice.
 * Supports Phase 1 Pre-Test Certificate & extensible future certificate types.
 */
const extractWoId = (result, arg) => {
  const raw =
    arg?.workOrderId ||
    result?.certificate?.workOrder?._id ||
    result?.certificate?.workOrder ||
    result?.inspectionRequest?.workOrder?._id ||
    result?.inspectionRequest?.workOrder;
  return raw ? String(raw) : '';
};

const extractReqId = (result, arg) => {
  const raw =
    arg?.requestId ||
    result?.inspectionRequest?._id ||
    result?.certificate?.coilInspectionRequest?._id ||
    result?.certificate?.coilInspectionRequest;
  return raw ? String(raw) : '';
};

export const certificatesApi = apiSlice.injectEndpoints({
  endpoints: (builder) => ({
    getCertificateTypes: builder.query({
      query: () => ({
        url: '/certificates/types',
        method: 'get',
      }),
      keepUnusedDataFor: 300,
      providesTags: [{ type: 'Certificates', id: 'TYPES' }],
    }),
    getCheckerUsers: builder.query({
      query: () => ({
        url: '/certificates/checker-users',
        method: 'get',
      }),
      providesTags: [{ type: 'Certificates', id: 'CHECKER_USERS' }],
    }),
    saveAhuTestCertificateDraft: builder.mutation({
      query: (data) => ({
        url: '/certificates/ahu-test/draft',
        method: 'post',
        data,
      }),
      invalidatesTags: (result, error, arg) => {
        const woId = extractWoId(result, arg);
        return [
          { type: 'Certificates', id: 'LIST' },
          { type: 'Certificates', id: 'ELIGIBLE_LIST' },
          ...(woId
            ? [{ type: 'Certificates', id: `WO_${woId}` }, { type: 'Certificates', id: `WO_PREFILL_${woId}` }]
            : []),
        ];
      },
    }),
    getEligibleCertificateItems: builder.query({
      query: (params = {}) => ({
        url: '/certificates/eligible-items',
        method: 'get',
        params,
      }),
      providesTags: [{ type: 'Certificates', id: 'ELIGIBLE_LIST' }],
    }),
    getWorkOrderCertificates: builder.query({
      query: (workOrderId) => ({
        url: `/certificates/work-order/${workOrderId}`,
        method: 'get',
      }),
      providesTags: (result, error, workOrderId) => [
        { type: 'Certificates', id: `WO_${workOrderId}` },
        { type: 'Certificates', id: 'LIST' },
      ],
    }),
    getCertificatePrefill: builder.query({
      query: ({
        workOrderId,
        workOrderItemId,
        certificateType = 'PRE_TEST',
        ahuCoilAssignmentId,
        coilTypeCode,
        ahuComponentAssignmentId,
        componentCode,
      }) => {
        const params = { certificateType };
        if (ahuCoilAssignmentId) params.ahuCoilAssignmentId = ahuCoilAssignmentId;
        if (coilTypeCode) params.coilTypeCode = coilTypeCode;
        if (ahuComponentAssignmentId) params.ahuComponentAssignmentId = ahuComponentAssignmentId;
        if (componentCode) params.componentCode = componentCode;
        return {
          url: `/certificates/prefill/${workOrderId}/${workOrderItemId}`,
          method: 'get',
          params,
        };
      },
      providesTags: (result, error, arg) => {
        const woId = arg?.workOrderId ? String(arg.workOrderId) : '';
        const itemId = arg?.workOrderItemId ? String(arg.workOrderItemId) : '';
        const certType = arg?.certificateType || 'PRE_TEST';
        const coilKey = arg?.ahuCoilAssignmentId ? `_${arg.ahuCoilAssignmentId}` : '';
        const filterKey = arg?.ahuComponentAssignmentId ? `_${arg.ahuComponentAssignmentId}` : '';
        return [
          { type: 'Certificates', id: `PREFILL_${woId}_${itemId}_${certType}${coilKey}${filterKey}` },
          ...(woId ? [{ type: 'Certificates', id: `WO_PREFILL_${woId}` }] : []),
        ];
      },
    }),
    getCertificates: builder.query({
      query: (params = {}) => ({
        url: '/certificates',
        method: 'get',
        params,
      }),
      providesTags: (result) =>
        result?.certificates
          ? [
              ...result.certificates.map(({ _id }) => ({ type: 'Certificates', id: _id })),
              { type: 'Certificates', id: 'LIST' },
            ]
          : [{ type: 'Certificates', id: 'LIST' }],
    }),
    getCertificateById: builder.query({
      query: (certificateId) => ({
        url: `/certificates/${certificateId}`,
        method: 'get',
      }),
      providesTags: (result, error, certificateId) => [{ type: 'Certificates', id: certificateId }],
    }),
    generateCertificate: builder.mutation({
      query: (data) => ({
        url: '/certificates',
        method: 'post',
        data,
      }),
      invalidatesTags: (result, error, arg) => {
        const woId = extractWoId(result, arg);
        const reqId = extractReqId(result, arg);
        return [
          { type: 'Certificates', id: 'LIST' },
          { type: 'Certificates', id: 'ELIGIBLE_LIST' },
          ...(woId ? [{ type: 'Certificates', id: `WO_${woId}` }, { type: 'Certificates', id: `WO_PREFILL_${woId}` }] : []),
          ...(reqId ? [{ type: 'CoilQcInspections', id: reqId }] : []),
          { type: 'CoilQcInspections', id: 'CERT_LIST' },
          { type: 'CoilQcInspections', id: 'QC_LIST' },
          { type: 'WorkOrders', id: 'LIST' },
        ];
      },
    }),
    reissueCertificate: builder.mutation({
      query: ({ certificateId, workOrderId, ...data }) => ({
        url: `/certificates/${certificateId}/reissue`,
        method: 'post',
        data,
      }),
      invalidatesTags: (result, error, arg) => {
        const woId = extractWoId(result, arg);
        return [
          { type: 'Certificates', id: arg?.certificateId },
          { type: 'Certificates', id: 'LIST' },
          { type: 'Certificates', id: 'ELIGIBLE_LIST' },
          ...(woId ? [{ type: 'Certificates', id: `WO_${woId}` }, { type: 'Certificates', id: `WO_PREFILL_${woId}` }] : []),
          { type: 'WorkOrders', id: 'LIST' },
        ];
      },
    }),

    // --- Separate Certificate Team & QC Team Inspection Workflow Endpoints (All Certificate Types) ---
    getCoilInspections: builder.query({
      query: (params = {}) => ({
        url: '/certificates/inspections',
        method: 'get',
        params,
      }),
      providesTags: (result) =>
        result?.requests
          ? [
              ...result.requests.map(({ _id }) => ({ type: 'CoilQcInspections', id: _id })),
              { type: 'CoilQcInspections', id: 'CERT_LIST' },
            ]
          : [{ type: 'CoilQcInspections', id: 'CERT_LIST' }],
    }),
    getCoilQcQueue: builder.query({
      query: (params = {}) => ({
        url: '/certificates/qc-inspections',
        method: 'get',
        params,
      }),
      providesTags: (result) =>
        result?.requests
          ? [
              ...result.requests.map(({ _id }) => ({ type: 'CoilQcInspections', id: _id })),
              { type: 'CoilQcInspections', id: 'QC_LIST' },
            ]
          : [{ type: 'CoilQcInspections', id: 'QC_LIST' }],
    }),
    getCoilInspectionById: builder.query({
      query: (requestId) => ({
        url: `/certificates/inspections/${requestId}`,
        method: 'get',
      }),
      providesTags: (result, error, requestId) => [{ type: 'CoilQcInspections', id: requestId }],
    }),
    saveCoilInspectionDraft: builder.mutation({
      query: (data) => ({
        url: '/certificates/inspections/draft',
        method: 'post',
        data,
      }),
      invalidatesTags: (result, error, arg) => {
        const reqId = extractReqId(result, arg);
        const woId = extractWoId(result, arg);
        return [
          ...(reqId ? [{ type: 'CoilQcInspections', id: reqId }] : []),
          { type: 'CoilQcInspections', id: 'CERT_LIST' },
          { type: 'Certificates', id: 'ELIGIBLE_LIST' },
          ...(woId ? [{ type: 'Certificates', id: `WO_${woId}` }, { type: 'Certificates', id: `WO_PREFILL_${woId}` }] : []),
        ];
      },
    }),
    sendCoilInspectionToQc: builder.mutation({
      query: ({ requestId, workOrderId: _woId, ...data }) => ({
        url: `/certificates/inspections/${requestId}/send-to-qc`,
        method: 'post',
        data,
      }),
      invalidatesTags: (result, error, arg) => {
        const woId = extractWoId(result, arg);
        return [
          { type: 'CoilQcInspections', id: arg?.requestId },
          { type: 'CoilQcInspections', id: 'CERT_LIST' },
          { type: 'CoilQcInspections', id: 'QC_LIST' },
          { type: 'Certificates', id: 'ELIGIBLE_LIST' },
          ...(woId ? [{ type: 'Certificates', id: `WO_${woId}` }, { type: 'Certificates', id: `WO_PREFILL_${woId}` }] : []),
        ];
      },
    }),
    startCoilQcInspection: builder.mutation({
      query: ({ requestId }) => ({
        url: `/certificates/qc-inspections/${requestId}/start`,
        method: 'post',
      }),
      invalidatesTags: (result, error, arg) => {
        const woId = extractWoId(result, arg);
        return [
          { type: 'CoilQcInspections', id: arg?.requestId },
          { type: 'CoilQcInspections', id: 'CERT_LIST' },
          { type: 'CoilQcInspections', id: 'QC_LIST' },
          { type: 'Certificates', id: 'ELIGIBLE_LIST' },
          ...(woId ? [{ type: 'Certificates', id: `WO_${woId}` }, { type: 'Certificates', id: `WO_PREFILL_${woId}` }] : []),
        ];
      },
    }),
    submitCoilQcInspection: builder.mutation({
      query: ({ requestId, workOrderId: _woId, ...data }) => ({
        url: `/certificates/qc-inspections/${requestId}/submit`,
        method: 'post',
        data,
      }),
      invalidatesTags: (result, error, arg) => {
        const woId = extractWoId(result, arg);
        return [
          { type: 'CoilQcInspections', id: arg?.requestId },
          { type: 'CoilQcInspections', id: 'CERT_LIST' },
          { type: 'CoilQcInspections', id: 'QC_LIST' },
          { type: 'Certificates', id: 'ELIGIBLE_LIST' },
          ...(woId ? [{ type: 'Certificates', id: `WO_${woId}` }, { type: 'Certificates', id: `WO_PREFILL_${woId}` }] : []),
        ];
      },
    }),
    returnCoilQcInspection: builder.mutation({
      query: ({ requestId, workOrderId: _woId, ...data }) => ({
        url: `/certificates/qc-inspections/${requestId}/return`,
        method: 'post',
        data,
      }),
      invalidatesTags: (result, error, arg) => {
        const woId = extractWoId(result, arg);
        return [
          { type: 'CoilQcInspections', id: arg?.requestId },
          { type: 'CoilQcInspections', id: 'CERT_LIST' },
          { type: 'CoilQcInspections', id: 'QC_LIST' },
          { type: 'Certificates', id: 'ELIGIBLE_LIST' },
          ...(woId ? [{ type: 'Certificates', id: `WO_${woId}` }, { type: 'Certificates', id: `WO_PREFILL_${woId}` }] : []),
        ];
      },
    }),
  }),
});

export const {
  useGetCertificateTypesQuery,
  useGetCheckerUsersQuery,
  useSaveAhuTestCertificateDraftMutation,
  useGetEligibleCertificateItemsQuery,
  useGetWorkOrderCertificatesQuery,
  useLazyGetCertificatePrefillQuery,
  useGetCertificatePrefillQuery,
  useGetCertificatesQuery,
  useGetCertificateByIdQuery,
  useGenerateCertificateMutation,
  useReissueCertificateMutation,
  useGetCoilInspectionsQuery,
  useGetCoilQcQueueQuery,
  useGetCoilInspectionByIdQuery,
  useSaveCoilInspectionDraftMutation,
  useSendCoilInspectionToQcMutation,
  useStartCoilQcInspectionMutation,
  useSubmitCoilQcInspectionMutation,
  useReturnCoilQcInspectionMutation,
} = certificatesApi;
