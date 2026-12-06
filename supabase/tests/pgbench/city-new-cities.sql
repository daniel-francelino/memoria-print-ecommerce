select public.shop_city_count('PT', 'Town' || chr(65 + :client_id % 26) || chr(65 + :client_id / 26), 'likely_human', 32000::smallint);
