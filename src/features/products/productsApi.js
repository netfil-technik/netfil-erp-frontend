import { apiSlice } from '../api/apiSlice';

/**
 * Products / Items RTK Query API Slice.
 * Preserves backend filtering, search, sorting, and server-side pagination parameters.
 * Provides caching and invalidation across catalog, quotations, requirements, and orders.
 */
export const productsApi = apiSlice.injectEndpoints({
  endpoints: (builder) => ({
    getItems: builder.query({
      query: (params = {}) => ({
        url: '/items',
        method: 'get',
        params,
      }),
      providesTags: (result) =>
        result?.items
          ? [
              ...result.items.map(({ _id }) => ({ type: 'Products', id: _id })),
              { type: 'Products', id: 'LIST' },
            ]
          : [{ type: 'Products', id: 'LIST' }],
    }),
    getItemById: builder.query({
      query: (itemId) => ({
        url: `/items/${itemId}`,
        method: 'get',
      }),
      providesTags: (result, error, id) => [{ type: 'Products', id }],
    }),
    getItemFilterOptions: builder.query({
      query: (params = {}) => ({
        url: '/items/filter-options',
        method: 'get',
        params,
      }),
      providesTags: [{ type: 'Products', id: 'FILTER_OPTIONS' }],
    }),
    getNextItemCode: builder.query({
      query: (params = {}) => ({
        url: '/items/next-code',
        method: 'get',
        params,
      }),
      providesTags: ['ItemNextCode'],
    }),
    createItem: builder.mutation({
      query: (itemData) => ({
        url: '/items',
        method: 'post',
        data: itemData,
      }),
      invalidatesTags: [{ type: 'Products', id: 'LIST' }, 'ItemNextCode'],
    }),
    checkDuplicateItem: builder.mutation({
      query: (itemData) => ({
        url: '/items/check-duplicate',
        method: 'post',
        data: itemData,
      }),
    }),
    updateItem: builder.mutation({
      query: ({ id, formData, data, ...itemData }) => ({
        url: `/items/${id}`,
        method: 'put',
        data: formData || data || itemData,
      }),
      invalidatesTags: (result, error, { id }) => [
        { type: 'Products', id },
        { type: 'Products', id: 'LIST' },
      ],
    }),
    updateItemStatus: builder.mutation({
      query: ({ id, status }) => ({
        url: `/items/${id}/status`,
        method: 'patch',
        data: { status },
      }),
      invalidatesTags: (result, error, { id }) => [
        { type: 'Products', id },
        { type: 'Products', id: 'LIST' },
      ],
    }),
    deleteItem: builder.mutation({
      query: (id) => ({
        url: `/items/${id}`,
        method: 'delete',
      }),
      invalidatesTags: (result, error, id) => [
        { type: 'Products', id },
        { type: 'Products', id: 'LIST' },
      ],
    }),
    uploadItemImage: builder.mutation({
      query: ({ id, formData }) => ({
        url: id ? `/items/${id}/image` : '/items/upload-image',
        method: id ? 'patch' : 'post',
        data: formData,
        headers: {
          'Content-Type': 'multipart/form-data',
        },
      }),
      invalidatesTags: (result, error, { id }) => [
        { type: 'Products', id },
        { type: 'Products', id: 'LIST' },
      ],
    }),
    removeItemImage: builder.mutation({
      query: (id) => ({
        url: `/items/${id}/image`,
        method: 'delete',
      }),
      invalidatesTags: (result, error, id) => [
        { type: 'Products', id },
        { type: 'Products', id: 'LIST' },
      ],
    }),
    uploadItemPCat: builder.mutation({
      query: ({ id, formData }) => ({
        url: id ? `/items/${id}/pcat` : '/items/upload-pcat',
        method: id ? 'patch' : 'post',
        data: formData,
        headers: {
          'Content-Type': 'multipart/form-data',
        },
      }),
      invalidatesTags: (result, error, { id }) =>
        id
          ? [
              { type: 'Products', id },
              { type: 'Products', id: 'LIST' },
            ]
          : [],
    }),
    getItemSpecifications: builder.query({
      query: (itemId) => ({
        url: `/items/${itemId}/specifications`,
        method: 'get',
      }),
      providesTags: (result, error, itemId) => [{ type: 'Products', id: `SPECS_${itemId}` }],
    }),
    getRawMaterials: builder.query({
      query: (params = {}) => ({
        url: '/raw-materials',
        method: 'get',
        params,
      }),
      providesTags: [{ type: 'RawMaterials', id: 'LIST' }],
    }),
    getRawMaterialFormData: builder.query({
      query: () => ({
        url: '/raw-materials/form-data',
        method: 'get',
      }),
      providesTags: [{ type: 'RawMaterials', id: 'FORM_DATA' }],
    }),
    getMocs: builder.query({
      query: (params = {}) => ({
        url: '/mocs',
        method: 'get',
        params,
      }),
      providesTags: (result) =>
        result?.mocs
          ? [
              ...result.mocs.map(({ _id }) => ({ type: 'Mocs', id: _id })),
              { type: 'Mocs', id: 'LIST' },
            ]
          : [{ type: 'Mocs', id: 'LIST' }],
    }),
    createMoc: builder.mutation({
      query: (mocData) => ({
        url: '/mocs',
        method: 'post',
        data: mocData,
      }),
      invalidatesTags: [
        { type: 'Mocs', id: 'LIST' },
        { type: 'RawMaterials', id: 'FORM_DATA' },
      ],
    }),
    getRawMaterialCategorySpecifications: builder.query({
      query: (categoryId) => ({
        url: `/raw-materials/categories/${categoryId}/specifications`,
        method: 'get',
      }),
      providesTags: (result, error, categoryId) => [{ type: 'RawMaterials', id: `CAT_SPECS_${categoryId}` }],
    }),
    checkDuplicateRawMaterial: builder.mutation({
      query: (itemData) => ({
        url: '/raw-materials/check-duplicate',
        method: 'post',
        data: itemData,
      }),
    }),
    createRawMaterial: builder.mutation({
      query: (itemData) => ({
        url: '/raw-materials',
        method: 'post',
        data: itemData,
      }),
      invalidatesTags: [
        { type: 'RawMaterials', id: 'LIST' },
        { type: 'RawMaterials', id: 'FORM_DATA' },
        { type: 'Products', id: 'LIST' },
        'ItemNextCode',
      ],
    }),
    uploadRawMaterialImage: builder.mutation({
      query: ({ formData }) => ({
        url: '/raw-materials/upload-image',
        method: 'post',
        data: formData,
        headers: {
          'Content-Type': 'multipart/form-data',
        },
      }),
    }),
    uploadRawMaterialPCat: builder.mutation({
      query: ({ formData }) => ({
        url: '/raw-materials/upload-pcat',
        method: 'post',
        data: formData,
        headers: {
          'Content-Type': 'multipart/form-data',
        },
      }),
    }),
    submitRawMaterialPrice: builder.mutation({
      query: ({ id, ...priceData }) => ({
        url: `/raw-materials/${id}/submit-price`,
        method: 'post',
        data: priceData,
      }),
      invalidatesTags: (result, error, { id }) => [
        { type: 'RawMaterials', id: 'LIST' },
        { type: 'RawMaterialPriceSubmissions', id: 'LIST' },
        { type: 'RawMaterialPriceSubmissions', id: `HISTORY_${id}` },
        { type: 'Products', id },
        { type: 'Products', id: 'LIST' },
      ],
    }),
    getRawMaterialPriceSubmissions: builder.query({
      query: (params = {}) => ({
        url: '/raw-materials/price-submissions',
        method: 'get',
        params,
      }),
      providesTags: (result) =>
        result?.submissions
          ? [
              ...result.submissions.map(({ _id }) => ({ type: 'RawMaterialPriceSubmissions', id: _id })),
              { type: 'RawMaterialPriceSubmissions', id: 'LIST' },
            ]
          : [{ type: 'RawMaterialPriceSubmissions', id: 'LIST' }],
    }),
    getRawMaterialPriceHistory: builder.query({
      query: (rawMaterialId) => ({
        url: `/raw-materials/${rawMaterialId}/price-history`,
        method: 'get',
      }),
      providesTags: (result, error, id) => [{ type: 'RawMaterialPriceSubmissions', id: `HISTORY_${id}` }],
    }),
    approveRawMaterialPrice: builder.mutation({
      query: ({ submissionId }) => ({
        url: `/raw-materials/price-submissions/${submissionId}/approve`,
        method: 'patch',
      }),
      invalidatesTags: (result) => {
        const rmId = result?.item?._id || result?.submission?.rawMaterial?._id || result?.submission?.rawMaterial;
        return [
          { type: 'RawMaterialPriceSubmissions', id: 'LIST' },
          { type: 'RawMaterials', id: 'LIST' },
          { type: 'Products', id: 'LIST' },
          ...(rmId
            ? [
                { type: 'RawMaterialPriceSubmissions', id: `HISTORY_${rmId}` },
                { type: 'Products', id: rmId },
              ]
            : []),
        ];
      },
    }),
    rejectRawMaterialPrice: builder.mutation({
      query: ({ submissionId, rejectionReason }) => ({
        url: `/raw-materials/price-submissions/${submissionId}/reject`,
        method: 'patch',
        data: { rejectionReason },
      }),
      invalidatesTags: (result) => {
        const rmId = result?.item?._id || result?.submission?.rawMaterial?._id || result?.submission?.rawMaterial;
        return [
          { type: 'RawMaterialPriceSubmissions', id: 'LIST' },
          { type: 'RawMaterials', id: 'LIST' },
          { type: 'Products', id: 'LIST' },
          ...(rmId
            ? [
                { type: 'RawMaterialPriceSubmissions', id: `HISTORY_${rmId}` },
                { type: 'Products', id: rmId },
              ]
            : []),
        ];
      },
    }),
    assignItemSpecification: builder.mutation({
      query: ({ itemId, specData }) => ({
        url: `/items/${itemId}/specifications`,
        method: 'post',
        data: specData,
      }),
      invalidatesTags: (result, error, { itemId }) => [{ type: 'Products', id: `SPECS_${itemId}` }],
    }),
    updateItemSpecification: builder.mutation({
      query: ({ itemId, specificationId, specData }) => ({
        url: `/items/${itemId}/specifications/${specificationId}`,
        method: 'put',
        data: specData,
      }),
      invalidatesTags: (result, error, { itemId }) => [{ type: 'Products', id: `SPECS_${itemId}` }],
    }),
    removeItemSpecification: builder.mutation({
      query: ({ itemId, specificationId }) => ({
        url: `/items/${itemId}/specifications/${specificationId}`,
        method: 'delete',
      }),
      invalidatesTags: (result, error, { itemId }) => [{ type: 'Products', id: `SPECS_${itemId}` }],
    }),
    getCoilTypes: builder.query({
      query: (params = {}) => ({
        url: '/coil-types',
        method: 'get',
        params,
      }),
      providesTags: [{ type: 'AhuCoilTypes', id: 'LIST' }],
    }),
    getCoilsByParent: builder.query({
      query: ({ parentId, includeInactive } = {}) => ({
        url: '/coils',
        method: 'get',
        params: {
          parentId,
          ...(includeInactive ? { includeInactive: 'true' } : {}),
        },
      }),
      providesTags: (result, error, { parentId } = {}) => [
        { type: 'Products', id: `COILS_${parentId || 'NONE'}` },
      ],
    }),
  }),
});

export const {
  useGetItemsQuery,
  useLazyGetItemsQuery,
  useGetItemByIdQuery,
  useGetItemFilterOptionsQuery,
  useGetNextItemCodeQuery,
  useCreateItemMutation,
  useCheckDuplicateItemMutation,
  useUpdateItemMutation,
  useUpdateItemStatusMutation,
  useDeleteItemMutation,
  useUploadItemImageMutation,
  useRemoveItemImageMutation,
  useGetItemSpecificationsQuery,
  useGetRawMaterialsQuery,
  useGetRawMaterialFormDataQuery,
  useGetMocsQuery,
  useCreateMocMutation,
  useGetRawMaterialCategorySpecificationsQuery,
  useCheckDuplicateRawMaterialMutation,
  useCreateRawMaterialMutation,
  useUploadRawMaterialImageMutation,
  useUploadRawMaterialPCatMutation,
  useUploadItemPCatMutation,
  useSubmitRawMaterialPriceMutation,
  useGetRawMaterialPriceSubmissionsQuery,
  useGetRawMaterialPriceHistoryQuery,
  useApproveRawMaterialPriceMutation,
  useRejectRawMaterialPriceMutation,
  useAssignItemSpecificationMutation,
  useUpdateItemSpecificationMutation,
  useRemoveItemSpecificationMutation,
  useGetCoilTypesQuery,
  useGetCoilsByParentQuery,
  useLazyGetCoilsByParentQuery,
} = productsApi;

export const useGetProductsQuery = useGetItemsQuery;
export const useGetProductByIdQuery = useGetItemByIdQuery;
export const useCreateProductMutation = useCreateItemMutation;
export const useUpdateProductMutation = useUpdateItemMutation;
export const useDeleteProductMutation = useDeleteItemMutation;
