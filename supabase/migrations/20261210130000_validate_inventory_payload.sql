-- Enforce the same collection limits even when clients bypass the UI.
alter table public.inventory_workspaces
  add constraint inventory_workspaces_payload_shape_check
  check (
    case
      when jsonb_typeof(payload) is distinct from 'object' then false
      when jsonb_typeof(payload #> '{data,sales}') is distinct from 'array' then false
      when jsonb_typeof(payload #> '{data,stock}') is distinct from 'array' then false
      when jsonb_typeof(payload #> '{data,deliveries}') is distinct from 'array' then false
      when jsonb_array_length(payload #> '{data,sales}') > 5000 then false
      when jsonb_array_length(payload #> '{data,stock}') > 5000 then false
      when jsonb_array_length(payload #> '{data,deliveries}') > 5000 then false
      when jsonb_typeof(payload -> 'reviews') is distinct from 'object' then false
      when jsonb_typeof(payload -> 'threshold') is distinct from 'number' then false
      when (payload ->> 'threshold')::numeric not between 1 and 30 then false
      else true
    end
  );
