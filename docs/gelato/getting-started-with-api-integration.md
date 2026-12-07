# Getting Started with API Integration

This article provides a comprehensive guide to integrating your custom store with Gelato's APIs, ensuring a seamless and efficient experience.

---

# Technical Documentation for the API Integration

Before diving into the integration process, it's crucial for your technical team to be well-versed in our technical documentation. You can access it [here](https://dashboard.gelato.com/docs/).

This documentation serves as a comprehensive resource, outlining all the necessary details and requirements. Make sure to review it periodically, as updates and new functionalities may be added.

---

# Gelato Dashboard

Consider the [Gelato Dashboard](https://developers.gelato.com/) your command center for all things related to your Gelato API integration. It provides:

- In-depth information on products offered by our global network, including pricing details.

- Complete control over orders placed through the Gelato API.

---

# Design Requirements and Product Mapping for API Integration

To ensure optimal print results, it's important to familiarize yourself with our [design requirements](https://support.gelato.com/en/articles/8996349). Please make sure the files you submit adhere to these guidelines.

Additionally, a clear understanding of [product UIDs](https://support.gelato.com/en/articles/8996081) and [how to map your products](https://support.gelato.com/en/articles/8996102) to Gelato's standards is essential for a smooth integration.

---

# Products, Pricing, and Shipping for API Integration

For detailed information regarding the products we offer, their specifications, geographical limitations, and pricing based on country and quantity, refer to the comprehensive [product catalog](https://dashboard.gelato.com/catalogue/categories) accessible through our dashboard. You can find further insights into products and designs [here](https://apisupport.gelato.com/hc/en-us/categories/360002182780-Products-and-Design).

As shipping prices are dynamic and based on real-time availability and methods in each country, they are not listed on the dashboard. For a comprehensive understanding of how shipping prices are determined, please refer to the information provided [here](https://support.gelato.com/en/articles/8996175).

---

# Testing Your API Integration

Once you're ready to test your integration, you can [generate a key](https://support.gelato.com/en/articles/8996574) and include it in the **X-API-KEY** header of your HTTP requests. This enables you to:

- [Request a quote](https://dashboard.gelato.com/docs/orders/v4/quote/).

- [Place a test order](https://dashboard.gelato.com/docs/orders/v4/create/) (these orders are automatically canceled and not shipped).

- [Get order statuses](https://dashboard.gelato.com/docs/orders/v4/get/) (in the Sandbox environment, this call will always return a "Cancelled" status).

Additional testing functionalities are available, allowing you to explore and understand the API's capabilities further. You can also utilize the [API Portal](https://support.gelato.com/en/articles/8996045) to request quotes and place test orders even before your integration is fully completed. This provides an opportunity to gain an initial understanding of the required information, the correct way to match files with the appropriate product UIDs, and the responses you can expect to receive.

When you use a key in your **Live** environment, you can experience the full order fulfillment process, including shipping and delivery to the provided address, allowing for end-to-end testing.

---

# Additional Information

We've compiled some additional resources that you might find helpful:

- [Shipping](https://support.gelato.com/en/articles/8996174): Essential details about our shipping processes.

- [Customer Service](https://support.gelato.com/en/articles/8996018): A detailed explanation of our customer service procedures and the information we require from you.

- [Terms of Use](https://www.gelato.com/en-US/legal/api-terms/): Our general terms of use for the service.