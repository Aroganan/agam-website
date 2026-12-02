import { supabase, supabaseConfigured } from './supabase-client.js';

const form = document.querySelector('[data-order-form]');

if (form) {
  const status = form.querySelector('[data-form-status]');
  const whatsappLink = form.querySelector('[data-whatsapp-follow-up]');
  const submitButton = form.querySelector('button[type="submit"]');

  function showWhatsappFollowUp(enquiry) {
    const message = [
      `New ${enquiry.service_type === 'pcb' ? 'PCB design/fabrication' : '3D printing'} enquiry`,
      `Name: ${enquiry.customer_name}`,
      `WhatsApp: ${enquiry.whatsapp}`,
      `Email: ${enquiry.email}`,
      `Details: ${enquiry.project_details}`,
      enquiry.dimensions ? `Dimensions: ${enquiry.dimensions}` : '',
      enquiry.quantity ? `Quantity: ${enquiry.quantity}` : '',
      enquiry.deadline ? `Deadline: ${enquiry.deadline}` : '',
    ].filter(Boolean).join('\n');
    const currentWhatsapp = document.querySelector('[data-content-href="contact.whatsapp.href"]')?.href
      ?? 'https://wa.me/94716889450';
    const followUpUrl = new URL(currentWhatsapp);
    followUpUrl.searchParams.set('text', message);
    whatsappLink.href = followUpUrl.toString();
    whatsappLink.hidden = false;
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    status.textContent = '';
    whatsappLink.hidden = true;

    const formData = new FormData(form);
    const enquiry = {
      service_type: form.dataset.service,
      customer_name: formData.get('customer_name').trim(),
      email: formData.get('email').trim(),
      whatsapp: formData.get('whatsapp').trim(),
      project_details: formData.get('project_details').trim(),
      dimensions: formData.get('dimensions').trim() || null,
      quantity: formData.get('quantity') ? Number(formData.get('quantity')) : null,
      deadline: formData.get('deadline') || null,
    };

    if (!supabaseConfigured) {
      status.textContent = 'Online ordering is not configured yet. Send your request through WhatsApp using the link below.';
      showWhatsappFollowUp(enquiry);
      return;
    }

    submitButton.disabled = true;
    try {
      const { error } = await supabase.from('enquiries').insert(enquiry);
      if (error) throw error;

      status.textContent = 'Your request has been saved. You can also send the details to us on WhatsApp.';
      showWhatsappFollowUp(enquiry);
      form.reset();
    } catch (error) {
      console.error('Unable to save order enquiry:', error);
      status.textContent = 'We could not save your request. Please try again or contact us on WhatsApp.';
      showWhatsappFollowUp(enquiry);
    } finally {
      submitButton.disabled = false;
    }
  });
}
